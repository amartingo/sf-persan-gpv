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
 * @function saveAsync
 * @this BoCall
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @description Handles saving a BoCall instance, ensuring proper time corrections, substitution flag updates, and synchronization with related objects and Salesforce events.  
 * Saves nested objects like job manager, attachments, and user daily reports while managing state-based constraints like abandoned calls.
 * @returns promise
 */
function saveAsync(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
/********************************************************************************************
*  2 CGCloud tables / 1 onPrem table                                                           *
*                                                                                           *
*  CGCloud:	-Customer related calls: Store Visit and Event record                         *
*           -Non customer related calls: Store only Event                                   *
*  onPrem:  -Only a call record for customer related and non customer related calls         *
*********************************************************************************************/

// check and correct start/end time timestamps (timezone differences)
me.checkStartEndTime();

var deferreds = [];
// Preserve Substitution Flag
var substitution = me.getSubstitution();
var subMainPKey = me.getSubMainPKey();
// Reset substitution flag in order not to be saved as long as the call is not completed
if ((me.getSubstitution() == "1" || !Utils.isEmptyString(me.getSubMainPKey())) && me.getClbStatus() !== BLConstants.VISIT.STATUS_COMPLETED) {
  me.setSubstitution("0");
  me.setSubMainPKey(" ");
}
//Update responsible to current user if required
var usrMainPKey = ApplicationContext.get('user').getPKey();
if (me.getResponsiblePKey() != usrMainPKey && me.isCallCompletion()) {
  me.setResponsiblePKey(usrMainPKey);
}
// SF/CASDIF: General Dif
// In SF, we need to store a record to "Event" as well.
// The Visit/Event write only QUEUES into the single global Facade.__txData buffer (via
// saveTrackedObject → putTrackedObjectInTransaction); the framework's single outer save
// envelope commits it alongside every nested save below. Now that no nested save owns a
// transaction (BoJobManager and LoCallAssetOverview no longer call startTransaction), nothing
// reassigns/drains __txData mid-flight, so the Core and legacy paths are identical — the
// earlier Core-only "commit the Visit write first, in its own transaction" workaround is gone.
deferreds.push(
  BoFactory.createObjectAsync("BoSfHelper", {}).then(
  function (helper) {
    //in case of normal save dateFrom/DateThru is a ANSI Datestring
    //in case od drag and drop of the call in the agenda date from is a javascript date
    if (me.getDateFrom() instanceof Date) {
      me.setDateFrom(Utils.convertDate2Ansi(me.getDateFrom()));
    }
    if (me.getDateThru() instanceof Date) {
      me.setDateThru(Utils.convertDate2Ansi(me.getDateThru()));
    }
    // Core: timeFrom arrives as '04:30:00.000Z' from SF; managed package arrives as '04:30'
    if(Utils.isCoreMode()){
      var ansi_sf_startDateTime = me.getDateFrom().substr(0,10) + " " + BLUtils.convertSFTimeToAnsiTime(me.getTimeFrom()) + ":00";
    } else {
      var ansi_sf_startDateTime = me.getDateFrom().substr(0,10) + " " + ("0" + me.getTimeFrom()).slice(-5) + ":00";
    }
    var additionalMappings = [
      { name: "sf_activityDateTime", dsColumn: "ActivityDateTime", value: Utils.convertAnsiDate2Date(ansi_sf_startDateTime).getTime() }
    ];
    // Store to Visit only, if it is a customer related call
    if (me.getLuCallMeta().getCompanyRequired() !== "Not required") {
      additionalMappings.push({ name: "sf_startDateTime", dsColumn: "PlannedVisitStartTime", value: Utils.convertAnsiDate2Date(ansi_sf_startDateTime).getTime() });
      additionalMappings.push({ name: "sf_endDateTime", dsColumn: "PlannedVisitEndTime", value: Utils.convertAnsiDate2Date(me.getDateThru().substr(0,10) + " " + me.getTimeThru() + ":00").getTime() });
      // GPV: alta de visita en el móvil (camino Retail Execution con el action plan "GPV Persan"):
      //  - RecordTypeId explícito (Visit.cgcloud__Default) leído de la tabla local; sin él la capa
      //    de sync manda el predeterminado del usuario (Master) y la subida falla (lección p. 78).
      //  - VisitorId = usuario: las visitas sin template bajan y se ven por VisitorId (lección 5.6).
      //  - PlaceId = RetailStore del cliente, no la "Default Location" (lección 5.3).
      //  - Las 3 tareas del plan (AssessmentTask RecordAction) en la misma transacción y detrás de la
      //    visita (Dependent_Lookups ParentId, lección 4.4). El servidor (GPV_VisitaPlanService) las
      //    enlaza con el plan y quita la visit template (flow GPV_Visita_Plantilla_Unica).
      //    Los nombres tienen que coincidir con los items de la template y con DsLoVisitAssessmentTask_sf.
      if ((me.getObjectStatus() & STATE.NEW) > 0) {
        additionalMappings.push({ name: "sf_visitorId", dsColumn: "VisitorId", value: ApplicationContext.get('user').getPKey() });
        return when.all([
          BoFactory.loadObjectByParamsAsync("LoMyGpvRecordType", { "sobjectType": "Visit", "developerName": "Default" }),
          BoFactory.loadObjectByParamsAsync("LoMyGpvRetailStore", { "accountPKey": me.getBpaMainPKey() })
        ]).then(function (gpvRes) {
          var rtItems = Utils.isDefined(gpvRes[0]) ? gpvRes[0].getAllItems() : [];
          if (rtItems.length > 0) {
            additionalMappings.push({ name: "sf_recordTypeId", dsColumn: "RecordTypeId", value: rtItems[0].getPKey() });
          } else {
            AppLog.error("GPV: no se encontró el record type Visit.Default en la base local");
          }
          var storeItems = Utils.isDefined(gpvRes[1]) ? gpvRes[1].getAllItems() : [];
          if (storeItems.length > 0) {
            me.setPlaceId(storeItems[0].getPKey());
          } else {
            AppLog.error("GPV: el cliente " + me.getBpaMainPKey() + " no tiene RetailStore en la base local");
          }
          return helper.saveTrackedObject(me, additionalMappings).then(function (saveResult) {
            var gpvTareas = ["Revisión", "Notas", "Foto incidencias"];
            var visitPKey = me.getPKey();
            return when.all(gpvTareas.map(function (nombre, idx) {
              return Facade.putTrackedObjectInTransaction({
                name: "AssessmentTask",
                idAttribute: "Id",
                idProperty: "pKey",
                mapping: {
                  "pKey": "Id",
                  "parentId": "ParentId",
                  "name": "Name",
                  "taskType": "TaskType",
                  "status": "Status",
                  "sequenceNumber": "SequenceNumber",
                  "isRequired": "IsRequired"
                },
                changeType: "N",
                data: {
                  "pKey": PKey.next(),
                  "parentId": visitPKey,
                  "name": nombre,
                  "taskType": "RecordAction",
                  "status": "NotStarted",
                  "sequenceNumber": idx + 1,
                  "isRequired": "0"
                }
              });
            })).then(function () {
              return saveResult;
            });
          });
        });
      }
      return helper.saveTrackedObject(me, additionalMappings);
    } else {
      // Combine activity date time for Event, needs to be set - required by SF
      if ((me.getObjectStatus() & STATE.NEW) > 0) {
        additionalMappings.push({name: "eventId", dsColumn: "Id", value: PKey.next()});
      }    
      var eventMapping = {
        "subject": "Subject",
        "duration": "DurationInMinutes",
        "eventId": "Id",
        "isPrivate" : "IsPrivate",  
        // Combined date/time fields
        "allDay": "IsAllDayEvent",
        "note": "Description"
      };
      additionalMappings.push({ name: "sf_startDateTime", dsColumn: "StartDateTime", value: Utils.convertAnsiDate2Date(ansi_sf_startDateTime).getTime() });
      additionalMappings.push({ name: "sf_endDateTime", dsColumn: "EndDateTime", value: Utils.convertAnsiDate2Date(me.getDateThru().substr(0,10) + " " + me.getTimeThru() + ":00").getTime() });
      // In case of non-customer call, the template needs to be stored with the event record
      if (me.getLuCallMeta().getCompanyRequired() === "Not required") {     
        eventMapping.clbMetaPKey = "Visit_Template__c";
        additionalMappings.push({name: "sf_call_template_name", dsColumn: "Type", value: me.getLuCallMeta().getId()});
      } 
      var mapping = {
        tableName: "Event",
        idColumn: "Id",
        idProperty: "eventId",
        columnMapping: eventMapping
      };
      return helper.saveTrackedObjectWithMapping(me, mapping, additionalMappings);
    }
  }));

// save list(s)
if (Utils.isDefined(me.getLoCssBLProcessingSchedule())) {
  deferreds.push(me.getLoCssBLProcessingSchedule().saveAsync());
}
if (Utils.isDefined(me.getLoCallAssetOverview())) {
  if (Utils.isCoreMode()) {
    // Push the visit status + key down so the AssetAudit save can propagate AssessmentTask
    // status on visit completion. LoCallAssetOverview has no clbStatus handle of its own —
    // this mirrors the setClbStatus / visitDeletionCleanup push already used for BoJobManager.
    me.getLoCallAssetOverview().visitClbStatus = me.getClbStatus();
    me.getLoCallAssetOverview().visitClbMainPKey = me.getPKey();
  }
  deferreds.push(me.getLoCallAssetOverview().saveAsync());
}
if (Utils.isDefined(me.getLoBpaUsrCallSettings())) {
  deferreds.push(me.getLoBpaUsrCallSettings().saveAsync());
}

// In Core mode, if this Visit is being deleted, signal to BoJobManager before calling saveAsync
if (Utils.isCoreMode() && (me.getObjectStatus() & STATE.DELETED) > 0) {
  me.getBoJobManager().visitDeletionCleanup = true;
}

// save nested object(s)
var boJobManagerPromise = me.getBoJobManager().saveAsync();

if (Utils.isDefined(me.getLoCallAttachments())){
  deferreds.push(boJobManagerPromise.then(function(saveResult){
    // BoJobManager.SaveAsync now resolves with two re-point maps: historicalQuestionKeyMapping
    // (legacy carry-forward + Core historical re-key) and pictureParentRemapping (Core ATI-fallback
    // slot → minted RVKPI id). Consult both below when re-pointing question attachments.
    var historicalQuestionKeyMapping = saveResult.historicalQuestionKeyMapping;
    var pictureParentRemapping = saveResult.pictureParentRemapping;
    //CGCloud: call attachments should be saved after BoJobManager is saved since pictures depend upon LoQuestions
    if(Utils.isDefined(me.getBoJobManager().getLoQuestions())){
      var loCallAttachments = me.getLoCallAttachments().getAllItems();
      var loQuestions = me.getBoJobManager().getLoQuestions().getAllItems();
      var questionsId = loQuestions.map(function(question){return question.getPKey();});
      var invalidPictures = [];
      var currentAttachment;
      var currentParentId;
      // Core: a picture question that was answered (picture attached) and then un-ticked WITHOUT
      // choosing yes/no never mints a RetailVisitKpi, so the question keeps its ATI-fallback pKey
      // (COALESCE(RetailVisitKpi.Id, AssessmentTaskIndDefinition.Id) in DsLoQuestions) and stays in
      // the question list. Its attachment is therefore still parented to a *live* question pKey, so
      // the parent-not-a-question test below would wrongly KEEP it — leaving the picture in the visit
      // "Pictures" section and a stale count badge + camera icon on the question. Collect the pKeys of
      // un-answered (done "0"/empty) questions so their attachments are swept as orphans too. Legacy
      // has no equivalent state (Boolean questions render as Toggle and un-answer deletes the question
      // row itself, not a separate RVKPI), so this is gated to Core.
      var unansweredQuestionIds = [];
      if(Utils.isCoreMode()){
        loQuestions.forEach(function(question){
          if(Utils.isEmptyString(question.getDone()) || question.getDone() === "0"){
            unansweredQuestionIds.push(question.getPKey());
          }
        });
      }

      for(var idxAttachments=0; idxAttachments < loCallAttachments.length; idxAttachments++){
        currentAttachment = loCallAttachments[idxAttachments];
        currentParentId = currentAttachment.getClbMainPKey();

        //only question attachments will be processed further
        if(currentParentId != me.getPKey()){
          //check if attachment reference was replaced while saving question in boJobManager .. if so replace reference key in attachment too
          if(historicalQuestionKeyMapping.containsKey(currentParentId)){
            currentAttachment.setClbMainPKey(historicalQuestionKeyMapping.get(currentParentId));
          } else if(pictureParentRemapping.containsKey(currentParentId)){
            //Core: attached to an ATI-fallback slot whose pKey converged to its minted RVKPI id
            currentAttachment.setClbMainPKey(pictureParentRemapping.get(currentParentId));
          } else if(!questionsId.includes(currentParentId) || unansweredQuestionIds.includes(currentParentId)){
            //check if there exist attachments without questions relation (e.g. if question done flag was removed) .. if so remove the attachment
            //Core: attachment still parented to a live question pKey, but that question is un-answered
            //(done "0"/empty) — so its picture is an orphan and must be removed (see comment above).
            invalidPictures.push(currentAttachment);
          }
        }
      }

      invalidPictures.forEach(function(invalidPicture){
        invalidPicture.remove();
      });

      // Core only: build a lookup that tells LoCallAttachments which AssessmentTask each
      // store-check picture belongs to, and hand it over before the attachment save runs.
      //
      // Background: a store-check picture is attached to a question, not to the visit. In
      // Core, that question is a RetailVisitKpi (RVKPI) and it is already backed by an
      // AssessmentTask. We want the picture's tag record (ATCD) to link to that SAME
      // AssessmentTask — NOT to a separate "Picture Audit" AssessmentTask (which is only
      // for visit-level pictures).
      //
      // The map is  question RVKPI id -> that question's AssessmentTask id:
      //   - key   = question.getPKey()      -> the RVKPI's Id, which is also the picture's
      //                                         clbMainPKey after the reconciliation above.
      //   - value = question.getJobListPKey() -> that RVKPI's AssessmentTaskId.
      //
      // Why pass a map instead of querying: at this point the RVKPI and its AssessmentTask
      // are still uncommitted (created in the same save), so a DB lookup would find nothing.
      // Passing the map is the only way for the attachment save to resolve the AT.
      if(Utils.isCoreMode()){
        var rvkpiIdToAssessmentTaskId = {};
        loQuestions.forEach(function(question){
          if(!Utils.isEmptyString(question.getJobListPKey())){
            rvkpiIdToAssessmentTaskId[question.getPKey()] = question.getJobListPKey();
          }
        });
        me.getLoCallAttachments().rvkpiIdToAssessmentTaskId = rvkpiIdToAssessmentTaskId;

        // BoJobManager.SaveCoreQuestions already queued a DELETE for the ATCD of any store-check
        // picture whose question was un-answered this save (it owns that cleanup, run ahead of the
        // RVKPI delete that would otherwise orphan the ATCD). Pass those ids through so the
        // attachment save below does not queue a second DELETE for the same ATCD pKey.
        me.getLoCallAttachments().alreadyDeletedAtcdIds = saveResult.deletedAtcdIds || [];
      }
    }
    return me.getLoCallAttachments().saveAsync();
  }));
} else{
  deferreds.push(boJobManagerPromise);
}

//no time entries when call is cancelled
if (me.getClbStatus() !== BLConstants.VISIT.STATUS_ABANDONED) {
  if (Utils.isDefined(me.getBoUserDailyReport())) {
    if (!Utils.isEmptyString(me.getTimeEntryPKey())) {
      if (me.getObjectStatus() !== STATE.DELETED) {
        if (Utils.isDefined(me.getCloseTimeEntry()) && me.getCloseTimeEntry() === '1') {
          deferreds.push(me.getBoUserDailyReport().closeTimeEntry(me.getTimeEntryPKey(), false).then(function () {
            return me.getBoUserDailyReport().saveAsync();
          }));
        } else {
          deferreds.push(me.getBoUserDailyReport().saveAsync());
        }

      } else {
        deferreds.push(me.getBoUserDailyReport().saveAsync());
      }
    }
  }
}

//Calculate KPI
if(me.getKpiRelevant() === "All"){
  deferreds.push(me.calculateKpi());
}

var promise = when.all(deferreds)
  .then(function () {
  // Restore preserved substitution flag
  me.setSubstitution(substitution);
  me.setSubMainPKey(subMainPKey);
  // initiate background sync if configured
  var syncOption = me.getLuCallMeta().getSyncOptions();
  if (me.isCallCompletion()) {
    if (syncOption == "CompleteCall" || syncOption == "CompleteCancelCall") {
      Facade.startBackgroundReplication();
    }
  } else if (me.getClbStatus() === BLConstants.VISIT.STATUS_ABANDONED && me.getOriginalClbStatus() !== BLConstants.VISIT.STATUS_ABANDONED) {
    if (syncOption == "CancelCall" || syncOption == "CompleteCancelCall") {
      Facade.startBackgroundReplication();
    }
  }
  //Reset object status for all to prevent multiple saves
  me.traverse(function(node){
    node.setObjectStatus(STATE.PERSISTED);
    if(node.isList) {
      node.getAllItems().forEach(function (item){
        item.setObjectStatus(STATE.PERSISTED);
      });
    }
  },function (a, b, c){});
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}