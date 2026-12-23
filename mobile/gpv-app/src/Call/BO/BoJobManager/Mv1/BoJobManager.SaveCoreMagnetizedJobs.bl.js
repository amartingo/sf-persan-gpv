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
 * @function saveCoreMagnetizedJobs
 * @this BoJobManager
 * @kind businessobject
 * @async
 * @namespace CORE
 * @param {Object} visitStatusToAtStatusMap - Map of visit status codes to AT status codes
 * @returns promise
 * @description Saves magnetized AssessmentTasks in Core mode with visit status propagation. Maps visit status to AT status and saves each magnetized job via BoSfHelper. Queues all writes into the shared transaction buffer; the framework's outer save envelope commits them.
 */
function saveCoreMagnetizedJobs(visitStatusToAtStatusMap){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  var promise = BoFactory.createObjectAsync("BoSfHelper", {}).then(function(helper) {
    var jobListPromises = [];
    var magnetizedItems = me.getLoMagnetizedJobList().getAllItems();

    // Same-session Complete-tap: LoMagnetizedJobList is loaded once at visit open and never
    // refreshed, so ATs freshly INSERTed by saveCoreQuestions this session are missing from it
    // and would be left at InProgress. Queue a Completed UPDATE for each such orphan (answered
    // questions whose jobListPKey isn't in magnetizedItems). Gated on STATUS_COMPLETED.
    if (me.getClbStatus() === BLConstants.VISIT.STATUS_COMPLETED &&
        Utils.isDefined(me.getLoQuestions())) {
      var magnetizedAtIds = {};
      magnetizedItems.forEach(function(item) {
        magnetizedAtIds[item.getPKey()] = true;
      });
      var orphanAtIds = {};
      me.getLoQuestions().getAllItems().forEach(function(q) {
        var atId = q.getJobListPKey();
        if (q.getDone() === "1" &&
            q.getVisible() === "1" &&
            !Utils.isEmptyString(atId) &&
            !magnetizedAtIds[atId]) {
          orphanAtIds[atId] = true;
        }
      });
      var completedAtStatus = visitStatusToAtStatusMap[BLConstants.VISIT.STATUS_COMPLETED];
      Object.keys(orphanAtIds).forEach(function(atId) {
        AppLog.info("BoJobManager.SaveCoreMagnetizedJobs [Orphan AT] atId=" + atId + " status=" + completedAtStatus);
        jobListPromises.push(Facade.putTrackedObjectInTransaction({
          name: "AssessmentTask",
          idAttribute: "Id",
          idProperty: "pKey",
          mapping: { pKey: "Id", status: "Status" },
          changeType: "U",
          data: { pKey: atId, status: completedAtStatus }
        }));
      });
    }

    // Nothing to save — return early. Include jobListPromises in the check so any orphan-AT
    // updates queued above still resolve even when magnetizedItems is empty.
    if (magnetizedItems.length === 0) {
      return jobListPromises.length === 0 ? when.resolve() : when.all(jobListPromises);
    }

    // No nested transaction: these AT status writes are queued into the single shared
    // Facade.__txData buffer via saveTrackedObjectWithMapping, and the framework's outer
    // save envelope (the only startTransaction/commit that wraps this BO save) flushes them.
    // A nested startTransaction/commit here would reassign/clear that shared buffer and could
    // drain a sibling phase's still-uncommitted writes (the visit-stuck-InProgress regression).
    magnetizedItems.forEach(function(jobListItem) {
      var atStatus;
      var columnMapping = {
        "clbMainPKey": "ParentId",
        "validFrom": "StartTime",
        "validThru": "EndTime"
      };

      if (jobListItem.getDemagnetizeOnSave() === "1") {
        // Preserve the AT's current status on detach — the tracked-object serializer
        // would otherwise emit Status=" " (the LiMagnetizedJobList default), which
        // Salesforce rejects as REQUIRED_FIELD_MISSING on the required Status picklist.
        var demagnetizeStatus = jobListItem.getDone() && !Utils.isEmptyString(jobListItem.getDone())
          ? jobListItem.getDone()
          : BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED;
        var extraColumns = [
          { name: "parentId", dsColumn: "ParentId", value: " " },
          { name: "status", dsColumn: "Status", value: demagnetizeStatus }
        ];
        AppLog.info("BoJobManager.SaveCoreMagnetizedJobs [MagnetizedJob] demagnetizing atId=" + jobListItem.getPKey() + " status=" + demagnetizeStatus);
        jobListPromises.push(helper.saveTrackedObjectWithMapping(jobListItem, {
          tableName: "AssessmentTask",
          idColumn: "Id",
          idProperty: "pKey",
          columnMapping: {}
        }, extraColumns));
      } else {
        if (me.getClbStatus() === BLConstants.VISIT.STATUS_INPROGRESS) {
          var hasAnsweredQuestions = me.getLoQuestions() && me.getLoQuestions().getAllItems().some(function(q) {
            return q.getJobListPKey() === jobListItem.getPKey() && q.getDone() === "1";
          });
          // Only lift status upward: promote to IN_PROGRESS only when the AT is still NOT_STARTED.
          // Never overwrite a terminal status (COMPLETED/SKIPPED/etc.) — a completed AT still has
          // answered questions, so an unconditional promotion would silently downgrade it.
          atStatus = (hasAnsweredQuestions && jobListItem.getDone() === BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED)
            ? BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS
            : jobListItem.getDone();
        } else if (me.getClbStatus() === BLConstants.VISIT.STATUS_COMPLETED) {
          // Visit-completion propagates Completed to ATs that have no in-flight
          // question activity (saveCoreQuestions handles the ones that do).
          atStatus = visitStatusToAtStatusMap[me.getClbStatus()];
        } else {
          // Planned (or any other non-forward state): preserve the AT's current
          // status. The map would otherwise map Planned → NotStarted and silently
          // downgrade a re-magnetized InProgress AT.
          atStatus = jobListItem.getDone();
        }

        // No-op guard: if the computed status already matches what's persisted and nothing
        // else on this item was touched (STATE.DIRTY unset), there's nothing to save. Skip it
        // rather than queue a redundant "U" — saveCoreQuestions runs next in the phase chain and
        // may delete this AT if an un-answer leaves it with no surviving RVKPI, and the framework
        // reports that U-then-D as a changeType conflict even though the delete is correct.
        var isJobListItemDirty = (jobListItem.getObjectStatus() & STATE.DIRTY) > 0;
        if (!isJobListItemDirty && atStatus === jobListItem.getDone()) {
          AppLog.info("BoJobManager.SaveCoreMagnetizedJobs [MagnetizedJob] skipping no-op update atId=" + jobListItem.getPKey() + " status=" + atStatus);
          return;
        }

        var extraColumns = [{ name: "status", dsColumn: "Status", value: atStatus }];
        AppLog.info("BoJobManager.SaveCoreMagnetizedJobs [MagnetizedJob] saving atId=" + jobListItem.getPKey() + " status=" + atStatus);
        jobListPromises.push(helper.saveTrackedObjectWithMapping(jobListItem, {
          tableName: "AssessmentTask",
          idColumn: "Id",
          idProperty: "pKey",
          columnMapping: columnMapping
        }, extraColumns));
      }
    });
    return when.all(jobListPromises);
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
