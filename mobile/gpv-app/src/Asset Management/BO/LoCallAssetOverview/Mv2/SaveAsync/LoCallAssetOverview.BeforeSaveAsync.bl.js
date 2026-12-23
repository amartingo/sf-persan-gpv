"use strict";

///////////////////////////////////////////////////////////////////////////////////////////////
//                 IMPORTANT - DO NOT MODIFY AUTO-GENERATED CODE OR COMMENTS                 //
//Parts of this file are auto-generated and modifications to those sections will be          //
//overwritten. You are allowed to modify:                                                    //
// - the tags in the jsDoc as described in the corresponding section                         //
// - the function name and its parameters                                                    //
// - the function body between the insertion ranges                                          //
//         "Add your customizing javaScript code below / above"                              //
//                                                                                           //
// NOTE:                                                                                     //
// - If you have created PRE and POST functions, they will be executed in the same order     //
//   as before.                                                                              //
// - If you have created a REPLACE to override core function, only the REPLACE function will //
//   be executed. PRE and POST functions will be executed in the same order as before.       //
//                                                                                           //
// - For new customizations, you can directly modify this file. There is no need to use the  //
//   PRE, POST, and REPLACE functions.                                                       //
//                                                                                           //
///////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Use the following jsDoc tags to describe the BL function. Setting these tags will
 * change the runtime behavior in the mobile app. The values specified in the tags determine
 * the name of the contract file. The filename format is “@this . @function .bl.js”.
 * For example, LoVisit.BeforeLoadAsync.bl.js
 * -> function: Name of the businessLogic function.
 * -> this: The LO, BO, or LU object that this function belongs to (and it is part of the filename).
 * -> kind: Type of object this function belongs to. Most common value is "businessobject".
 * -> async: If declared as async then the function should return a promise.
 * -> param: List of parameters the function accepts. Make sure the parameters match the function signature.
 * -> module: Use CORE or CUSTOM. If you are a Salesforce client or an implementation partner, always use CUSTOM to enable a seamless release upgrade.
 * -> maxRuntime: Maximum time this function is allowed to run, takes integer value in ms. If the max time is exceeded, error is logged.
 * -> returns: Type and variable name in which the return value is stored.
 * @function beforeSaveAsync
 * @this LoCallAssetOverview
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {Object} context
 * @returns promise
 */
function beforeSaveAsync(context){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var promise = when.resolve(context);
var items = me.getAllItems();
var stateNewDirty = STATE.NEW | STATE.DIRTY;

// Scan-method default — identical to legacy logic. Note: getMethod(" ") looks like a
// positional-arg call but the getter ignores arguments and returns the property. The
// framework defaults DomAstSurveyMethod to 'M' (per Domains.xml), so getMethod(...)
// is virtually always truthy here — meaning the gate effectively always fires and
// scanmethod is overridden to 'S' whenever presence is '2' or '3'. Preserved verbatim
// to avoid changing legacy semantics; cleaner expression would be a presence-only gate.
for(var i = 0; i < items.length; i++){
  var scanmethod = items[i].getMethod();
  if(items[i].getPresence() === "3" || items[i].getPresence() === "2"){
    if(items[i].getMethod(" ") || items[i].getMethod() === null){
      scanmethod = "S";
    }
  }
  if (items[i].getObjectStatus() === stateNewDirty){
    items[i].setPKey(PKey.next());
  }
  if (items[i].salesOrg === " "){
    items[i].salesOrg = ApplicationContext.get('user').getSalesOrg();
  }
  items[i].setMethod(scanmethod);
}

if (Utils.isCoreMode()) {
  // Core: editableEntity is RetailVisitKpi (per-AID rows + AssessmentIndValue children), not Asset_Audit__c.
  // Fan out one RVKPI per AID + one AIV per Picklist AID. Note text is stored in AssessmentTask.Comments
  // (one AT per asset, so Comments is not shared). ATD identified by TaskType = 'AssetAudit'.
  // If no AssessmentTask exists for this asset on this visit yet, the save creates one inline (mirrors
  // BoJobManager.SaveAsync's pattern for surveys/questions).
  // Only fan out items the rep actually edited (DIRTY bit set). prepareAstSurveyItem marks a
  // freshly-opened survey NEW-only (present == "0") or NEW|DIRTY (present == "1") so that
  // "it is not saved until the user changes something" — legacy Facade.saveListAsync persists
  // DIRTY rows only and skips NEW-only ones. A plain "!== STATE.PERSISTED" filter would catch
  // NEW-only items too, creating phantom AT/RVKPI/AIV rows on open-then-back with no edit.
  // Masking on STATE.DIRTY restores the legacy contract: NEW-only is skipped, NEW|DIRTY (and
  // any plain DIRTY reopen edit) is saved.
  var dirtyItems = items.filter(function(item){ return (item.getObjectStatus() & STATE.DIRTY) !== 0; });

  // Visit status is pushed down from BoCall.SaveAsync (LoCallAssetOverview has no clbStatus of
  // its own). An AssetAudit AssessmentTask is only ever created while the visit is InProgress
  // (the rep audits an asset), so InProgress is always the base status and the only transition
  // this save acts on is completion: on completion we sweep every AssetAudit AT for this visit
  // to Completed — including audits saved in a prior action and not re-touched now. Abandon and
  // delete are NOT handled here — BoJobManager.CleanupVisitAssessments already sweeps every AT
  // on the visit to Cancelled (abandon) or removes them (delete); duplicating that would leave
  // two files writing the same rows.
  var visitStatus  = me.visitClbStatus;
  var isCompletion = visitStatus === BLConstants.VISIT.STATUS_COMPLETED;
  var newAtStatus  = isCompletion ? BLConstants.ASSESSMENT_TASK.STATUS_COMPLETED : BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS;

  // Prefer the visit key pushed from BoCall (available even when nothing is dirty, e.g. a
  // complete-visit action with no asset edit); fall back to a dirty item's clbMainPKey.
  var clbMainPKey = !Utils.isEmptyString(me.visitClbMainPKey)
    ? me.visitClbMainPKey
    : (dirtyItems.length > 0 ? dirtyItems[0].getClbMainPKey() : "");

  // Nothing edited and not completing the visit — no AT to create and no status sweep to run.
  if (dirtyItems.length === 0 && !isCompletion) { return promise; }

  if (Utils.isEmptyString(clbMainPKey)) {
    AppLog.warn("LoCallAssetOverview.BeforeSaveAsync [Visit SKIP] no clbMainPKey resolved — skipping save fan-out");
    return promise;
  }

  // Column-mapping constants for the putTrackedObjectInTransaction shapes.
  // Keys are JS-side property names in the `data` object; values are the SF column names.
  // AssessmentTask has no CustomContextId column — the asset link lives on each RetailVisitKpi
  // child (CustomContextId). The per-asset note is stored in AssessmentTask.Comments (one AT per
  // asset, so not shared — same column BoIssueNote uses).
  var AT_INSERT_MAPPING         = { pKey: "Id", atdId: "AssessmentTaskDefinitionId", parentId: "ParentId", taskType: "TaskType", status: "Status", name: "Name", description: "Description", assignedTo: "AssignedToId", orgUnit: "InternalOrganizationUnitId", startTime: "StartTime", customerId: "PartyReferenceRecordId", comments: "Comments" };
  var AT_NOTE_UPDATE_MAPPING    = { pKey: "Id", comments: "Comments" };
  var RVKPI_INSERT_MAPPING      = { pKey: "Id", atId: "AssessmentTaskId", aidId: "AssessmentIndDefinitionId", ctxId: "CustomContextId", visitId: "VisitId", responseType: "ResponseType" };
  var AIV_INSERT_MAPPING        = { aivId: "Id", aivSourceId: "SourceObjectId", aivAidvId: "AssessmentIndDefinedValueId" };
  var AIV_UPDATE_MAPPING        = { aivId: "Id", aivAidvId: "AssessmentIndDefinedValueId" };

  var assetOverviewDataSource = AppManager.getDataSourceByDataSourceName("DsLoCallAssetOverview");
  // AssetAuditAidIdsByName resolves the asset-audit AIDs via the AssessmentTaskIndDefinition
  // junction on the AssetAudit ATD, dual-checked against the stable AssessmentKpi classifier
  // (rename-proof) — or Name = 'DomAstSurveyMethod' for the method AID, which has no KPI. This
  // mirrors the <Load> read (atidJunctionJoin + aidPicklistValueByKpi), keeping save and read
  // symmetric. Requires the junction to be seeded for the AssetAudit ATD
  // (coreOrgSetup/data/core/records/AssessmentTaskIndDefinition.csv); an unseeded junction
  // yields zero AIDs and the fan-out writes nothing — the seed is part of the contract.
  promise = when.all([
    Facade.executeQueries([
      assetOverviewDataSource.getCustomStatement("AssetAuditAssessmentTasksForVisit")({ clbMainPKey: clbMainPKey }),
      assetOverviewDataSource.getCustomStatement("AssetAuditAidIdsByName")({}),
      assetOverviewDataSource.getCustomStatement("ExistingAssetAuditRvkpis")({
        clbMainPKey: clbMainPKey,
        assetIds: dirtyItems.map(function(item){ return item.getAssetPKey(); })
      }),
      assetOverviewDataSource.getCustomStatement("AssetAuditAtdId")({})
    ]),
    Facade.getListAsync(LO_DATATYPESFORPICKLISTCACHE, {})
  ]).then(function(loadResults){
    var sqlResults        = loadResults[0];
    var atRows            = sqlResults[0];
    var aidRows           = sqlResults[1];
    var existingRvkpiRows = sqlResults[2];
    var atdRows           = sqlResults[3];
    var picklistCache     = loadResults[1];

    // Build lookup maps: AID Id by Name, picklist option pKey (= AIDV Id) by toggleId|code,
    // and existing RVKPI/AIV by assetId|aidName so we can decide INSERT vs UPDATE per AID.
    var aidIdByName = {};
    aidRows.forEach(function(row){ aidIdByName[row.Name] = row.Id; });

    // The org renames the configurable AIDs (e.g. DomAstCondition -> 'Condition'), so AID.Name
    // is not a stable key for them. AID.AssessmentKpi is the admin-assigned, rename-proof
    // classifier — map it to the current (renamed) AID.Name so the four configurable fields
    // below can be addressed by KPI while every downstream map (aidIdByName, aidvIdByCode keyed
    // on the picklist cache's toggleId=AID.Name, existingByAssetAid) stays keyed by Name.
    var nameByKpi = {};
    aidRows.forEach(function(row){ if (row.AssessmentKpi) { nameByKpi[row.AssessmentKpi] = row.Name; } });
    // Resolve each audit field by its stable KPI (rename-proof). aidRows comes from
    // AssetAuditAidIdsByName, which is scoped to AIDs junction-linked to the AssetAudit ATD
    // AND carrying one of the five audit KPIs — so every name here is guaranteed to be an
    // Asset-Audit indicator. Presence keeps its fixed DomAst* name but is also KPI-addressable.
    var presenceName       = nameByKpi["AssetVisibility"];
    var conditionName      = nameByKpi["AssetCondition"];
    var usageName          = nameByKpi["AssetUsage"];
    var locationName       = nameByKpi["AssetLocation"];
    var locationRatingName = nameByKpi["AssetRating"];

    var aidvIdByCode = {};
    picklistCache.forEach(function(picklistRow){
      aidvIdByCode[picklistRow.toggleId + "|" + picklistRow.code] = picklistRow.pKey;
    });

    var existingByAssetAid = {};
    existingRvkpiRows.forEach(function(row){
      existingByAssetAid[row.assetId + "|" + row.aidName] = row;
    });

    // No nested transaction: all AT/RVKPI/AIV writes below queue into the single shared
    // Facade.__txData buffer, which the framework's outer save envelope (driving this BO
    // save) flushes. A nested startTransaction/commit here would clear that shared buffer
    // and could drain a sibling BoJobManager phase's still-uncommitted writes. All dedup
    // reads (atRows, existingRvkpiRows, atdRows) already ran before this point.
    var pendingWrites = [];

    // Build a map of existing ATs by assetId (one AT per asset). The query returns all
    // AssetAudit ATs for this visit with their CustomContextId (= assetId).
    var atByAsset = {};
    atRows.forEach(function(row){
      if (row.assetId) { atByAsset[row.assetId] = row.Id; }
    });

    // Resolve the AssetAudit ATD Id once (shared by all per-asset ATs).
    var assetAuditAtdId = atdRows[0] && atdRows[0].Id;
    if (!assetAuditAtdId) {
      AppLog.warn("LoCallAssetOverview.BeforeSaveAsync [ATD SKIP] no active AssetAudit ATD found in org config — skipping save fan-out (clbMainPKey=" + clbMainPKey + ")");
      return;
    }

    var user = ApplicationContext.get("user");
    // Customer Id is taken from any dirty item — every LoCallAssetOverview item shares
    // the same customer (the visit's account). Empty string fallback matches the FW's
    // default for unset string FKs and is the safest non-null sentinel. On a no-edit
    // completion sweep dirtyItems is empty and no AT INSERT runs, so customerId is unused.
    var customerId = (dirtyItems.length > 0 && dirtyItems[0].getBpaCustomerPKey && dirtyItems[0].getBpaCustomerPKey()) || " ";

    dirtyItems.forEach(function(item){
      var assetId = item.getAssetPKey();

      // Resolve (or create) the AssessmentTask for this asset on this visit.
      // - If one exists (atByAsset[assetId]), reuse its Id (the typical path after first save).
      // - If missing, queue an INSERT for a fresh AT (ParentId = current visit, TaskType =
      //   'AssetAudit'). One AT per asset per visit — enables granular per-asset tracking.
      //   The AT carries no asset column (AssessmentTask has none on this platform); the asset
      //   link lives on each child RVKPI's CustomContextId. Reusing an old AT from a different
      //   visit would file the new audits under the wrong visit.
      // Note is stored in this asset's AssessmentTask.Comments (one AT per asset, not shared).
      var noteText = item.getNote();
      var assessmentTaskId = atByAsset[assetId];
      if (!assessmentTaskId) {
        assessmentTaskId = PKey.next();
        atByAsset[assetId] = assessmentTaskId;  // cache so second dirty item for same asset reuses it
        AppLog.info("LoCallAssetOverview.BeforeSaveAsync [AT INSERT] creating AssetAudit AT for asset assetId=" + assetId + " visit clbMainPKey=" + clbMainPKey + " atId=" + assessmentTaskId);
        pendingWrites.push(Facade.putTrackedObjectInTransaction({
          name: "AssessmentTask", idAttribute: "Id", idProperty: "pKey",
          mapping: AT_INSERT_MAPPING, changeType: "N",
          data: {
            pKey:        assessmentTaskId,
            atdId:       assetAuditAtdId,
            parentId:    clbMainPKey,
            taskType:    "AssetAudit",
            status:      newAtStatus,
            name:        "Asset Audit",
            description: "Asset Audit for " + (item.getAssetName() || assetId),
            assignedTo:  user.getPKey(),
            orgUnit:     user.getInternalOrgUnitId(),
            startTime:   Utils.createAnsiDateTimeNow(),
            customerId:  customerId,
            comments:    (Utils.isEmptyString(noteText)) ? " " : noteText
          }
        }));
      } else if (!Utils.isEmptyString(noteText)) {
        // AT already exists — update its note (Comments) if the rep entered/changed one.
        pendingWrites.push(Facade.putTrackedObjectInTransaction({
          name: "AssessmentTask", idAttribute: "Id", idProperty: "pKey",
          mapping: AT_NOTE_UPDATE_MAPPING, changeType: "U",
          data: { pKey: assessmentTaskId, comments: noteText }
        }));
      }

      // Each field is addressed by an AID.Name (from the junction-scoped AssetAuditAidIdsByName).
      // The five configurable/presence fields use their KPI-resolved name; a field whose KPI
      // didn't resolve yields an undefined name and is skipped by the aidIdByName guard below.
      // Survey method is addressed by the fixed platform-managed AID name 'DomAstSurveyMethod'
      // (it has no standard AssessmentKpi, so Name is the stable key — and 'AssetPlacement' is
      // intentionally NOT used, it classifies an unrelated competitor-presence Boolean). The
      // method AID + its defined values are seeded in the org and junction-linked to the
      // AssetAudit ATD; until present, aidIdByName["DomAstSurveyMethod"] is undefined and this
      // pair is skipped harmlessly.
      var aidValuePairs = [
        [presenceName,           item.getPresence()],
        [conditionName,          item.getCondition()],
        [usageName,              item.getUsage()],
        [locationName,           item.getLocation()],
        [locationRatingName,     item.getLocationRating()],
        ["DomAstSurveyMethod",   item.getMethod()]
      ];

      aidValuePairs.forEach(function(aidValuePair){
        var aidName     = aidValuePair[0];
        var pickedCode  = aidValuePair[1];
        if (Utils.isEmptyString(pickedCode) || !aidIdByName[aidName]) { return; }

        var pickedAidvId = aidvIdByCode[aidName + "|" + pickedCode];
        if (!pickedAidvId) { return; }

        var existingRvkpi = existingByAssetAid[assetId + "|" + aidName];
        var rvkpiId       = existingRvkpi ? existingRvkpi.rvkId : PKey.next();

        if (!existingRvkpi) {
          pendingWrites.push(Facade.putTrackedObjectInTransaction({
            name: "RetailVisitKpi", idAttribute: "Id", idProperty: "pKey",
            mapping: RVKPI_INSERT_MAPPING, changeType: "N",
            // VisitId links the RVKPI directly to the current visit (mirrors BoJobManager's
            // survey/question RVKPI inserts). Previously omitted, leaving VisitId NULL —
            // the visit was only reachable indirectly via the parent AssessmentTask.ParentId.
            data: { pKey: rvkpiId, atId: assessmentTaskId, aidId: aidIdByName[aidName], ctxId: assetId, visitId: clbMainPKey, responseType: "Manual" }
          }));
        }

        pendingWrites.push(existingRvkpi && existingRvkpi.aivId
          ? Facade.putTrackedObjectInTransaction({
              name: "AssessmentIndValue", idAttribute: "Id", idProperty: "aivId",
              mapping: AIV_UPDATE_MAPPING, changeType: "U",
              data: { aivId: existingRvkpi.aivId, aivAidvId: pickedAidvId }
            })
          : Facade.putTrackedObjectInTransaction({
              name: "AssessmentIndValue", idAttribute: "Id", idProperty: "aivId",
              mapping: AIV_INSERT_MAPPING, changeType: "N",
              data: { aivId: PKey.next(), aivSourceId: rvkpiId, aivAidvId: pickedAidvId }
            }));
      });
      // Note was written to this asset's AssessmentTask.Comments above (at AT INSERT/UPDATE).
    });

    // Completion sweep: when the visit is being completed, flip every pre-existing AssetAudit
    // AssessmentTask for this visit to Completed. atRows holds the ATs already in the DB (audits
    // saved in a prior action); ATs freshly INSERTed above are already born with newAtStatus
    // (= Completed on completion), so they are intentionally excluded here to avoid a redundant
    // UPDATE of a row created in the same transaction.
    if (isCompletion) {
      atRows.forEach(function(row){
        if (row.Id) {
          AppLog.info("LoCallAssetOverview.BeforeSaveAsync [AT COMPLETE] atId=" + row.Id + " visit clbMainPKey=" + clbMainPKey);
          pendingWrites.push(Facade.putTrackedObjectInTransaction({
            name: "AssessmentTask", idAttribute: "Id", idProperty: "pKey",
            mapping: { pKey: "Id", status: "Status" }, changeType: "U",
            data: { pKey: row.Id, status: BLConstants.ASSESSMENT_TASK.STATUS_COMPLETED }
          }));
        }
      });
    }

    // Reset object status once all writes have been queued into the shared __txData buffer.
    // The framework's outer save envelope performs the single commit; matching the legacy
    // path below, status is reset after queueing rather than after a (now-removed) nested commit.
    return when.all(pendingWrites)
      .then(function(){
        me.traverse(function(node){
          node.setObjectStatus(STATE.PERSISTED);
          if(node.isList){
            node.getAllItems().forEach(function (item){
              item.setObjectStatus(STATE.PERSISTED);
            });
          }
        },function (a, b, c){});
      });
  });
} else {
  Facade.saveListAsync(me);

  //Reset object status for all to prevent multiple saves
  me.traverse(function(node){
    node.setObjectStatus(STATE.PERSISTED);
    if(node.isList){
      node.getAllItems().forEach(function (item){
        item.setObjectStatus(STATE.PERSISTED);
      });
    }
  },function (a, b, c){});
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}