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
 * @this BoJobManager
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @description Saves and updates job-related data, ensuring consistency in surveys, task lists, and historical question mappings for accurate tracking and reporting.
 * @returns promise
 */
function saveAsync(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  // Core mode: Handle visit cancellation/deletion cleanup
  // Detect deletion: Check if visitDeletionCleanup flag is set (from BoCall.SaveAsync line 147-151)
  // Detect cancellation: Check if visit status is ABANDONED (from BoCall.Cancel line 72)
  if (Utils.isCoreMode()) {
    var isDeleted = me.visitDeletionCleanup === true;
    var isCancelled = me.getClbStatus() === BLConstants.VISIT.STATUS_ABANDONED;

    if (isDeleted || isCancelled) {
      var visitPKey = me.getClbMainPKey();
      var operationType = isDeleted ? "Deletion" : "Cancellation";

      AppLog.info("BoJobManager.SaveAsync [Core Cleanup] Triggering cleanupVisitAssessments for " + operationType +
                  " visitId=" + visitPKey + " isDeleted=" + isDeleted);

      // Call cleanupVisitAssessments to handle AIV/RVKPI/AT cleanup
      // isDeleted=true for deletion (hard delete), false for cancellation (soft delete/demagnetize)
      return me.cleanupVisitAssessments(visitPKey, isDeleted);
    }
  }
var promises = [];
// Core mode: collect the save phases as deferred thunks so they can be run
// sequentially (see the orchestration block below). The phases no longer own nested
// transactions — every write queues into the single shared Facade.__txData buffer and
// is flushed by the framework's outer save envelope. Sequencing is kept only for the
// in-memory LoJobDefinitions data dependency (surveys stamp AT ids that questions read
// back), not to avoid a commit race.
var corePhases = [];
var historicalQuestionKeyMapping = Utils.createDictionary();
// Separate from the historical-question mapping above: this tracks Core-only picture-parent
// re-points, where a freshly-answered ATI-fallback slot's pKey converged to its minted RVKPI id
// (see saveCoreQuestions). These are NOT historical questions, so they are kept in their own
// dictionary; BoCall.SaveAsync consults both when re-pointing attachments after save.
var pictureParentRemapping = Utils.createDictionary();
// Shared accumulator across POSes: collects RVKPI ids deleted by survey un-answers so the
// questions phase's cleanupEmptyStandardAts can delete a standard AT whose sole occupant was
// an un-answered survey (surveys → questions sequencing means questions runs last).
var surveyDeletedRvkpiIds = [];
// Ids of AssessmentTaskContentDocument (ATCD) rows deleted by saveCoreQuestions' un-answer path
// (see saveCoreQuestions) — a store-check picture's ATCD is orphaned once its RVKPI is deleted, so
// that path deletes it directly. Passed back to BoCall.SaveAsync so the attachment save does not
// independently queue a second DELETE for the same ATCD pKey.
var deletedAtcdIds = [];

// ─── Non-Core / Legacy paths ──────────────────────────────────────────────────

if (Utils.isDefined(me.getLoPOS())) {
  var aPOS = me.getLoPOS().getAllItems();
  var idxPOS;
  var loSurveys;
  // LoCurrentSurveys is undefined when call is completed from outside.
  if (Utils.isDefined(me.getLoCurrentSurveys())) {
    me.getLoCurrentSurveys().suspendListRefresh();
  }
  for (idxPOS = 0; idxPOS < aPOS.length; idxPOS++) {
    if (!Utils.isCoreMode()) {
        aPOS[idxPOS].setQuestionsInitialized("0");
      }
    loSurveys = aPOS[idxPOS].getSurveys();
    if (Utils.isDefined(loSurveys)) {
      me.resetUnansweredSurveys(loSurveys);

      if (Utils.isCoreMode()) {
        // Defer as a thunk (not an eager promise) so the phase runs sequentially in the
        // orchestration below — surveys must stamp LoJobDefinitions before questions reads it.
        // Capture loSurveys per iteration since it is reassigned across the POS loop.
        (function(loSurveysForThisPos) {
          corePhases.push(function() { return me.saveCoreSurveys(loSurveysForThisPos, surveyDeletedRvkpiIds); });
        })(loSurveys);
      } else {
        promises.push(Facade.saveListAsync(loSurveys));
      }
    }
  }
  if (Utils.isDefined(me.getLoCurrentSurveys())) {
    me.getLoCurrentSurveys().resumeListRefresh(true);
  }
}

// Map visit status to AssessmentTask status (used in multiple core mode save operations)
var visitStatusToAtStatusMap = {};
visitStatusToAtStatusMap[BLConstants.VISIT.STATUS_PLANNED]    = BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED;
visitStatusToAtStatusMap[BLConstants.VISIT.STATUS_ABANDONED]  = BLConstants.ASSESSMENT_TASK.STATUS_CANCELLED;
visitStatusToAtStatusMap[BLConstants.VISIT.STATUS_INPROGRESS] = BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS;
visitStatusToAtStatusMap[BLConstants.VISIT.STATUS_COMPLETED]  = BLConstants.ASSESSMENT_TASK.STATUS_COMPLETED;

if (Utils.isDefined(me.getLoMagnetizedJobList())) {
  if (Utils.isCoreMode()) {
    // Defer as a thunk so this phase runs in the sequential chain below. Its writes queue
    // into the shared __txData buffer and are flushed by the framework's outer save envelope.
    corePhases.push(function() { return me.saveCoreMagnetizedJobs(visitStatusToAtStatusMap); });
  } else {
    promises.push(Facade.saveListAsync(me.getLoMagnetizedJobList()));
  }
}

if (Utils.isDefined(me.getLoQuestions())) {
  var questions = me.getLoQuestions().getAllItems();

  if (Utils.isCoreMode()) {
    // Defer as a thunk so this phase runs after surveys in the sequential chain below (it
    // reads the AT ids surveys stamped onto LoJobDefinitions). Writes queue into the shared
    // __txData buffer and are flushed by the framework's outer save envelope.
    corePhases.push(function() { return me.saveCoreQuestions(questions, historicalQuestionKeyMapping, pictureParentRemapping, visitStatusToAtStatusMap, surveyDeletedRvkpiIds, deletedAtcdIds); });

  } else {
    // Legacy (non-Core) question handling
    var newHistoricalQuestionKey = "";
    me.getLoQuestions().suspendListRefresh();
    for (var idxQuestions = 0; idxQuestions < questions.length; idxQuestions++) {
      if (questions[idxQuestions].getDone() == "1" && questions[idxQuestions].getVisible() == "1" &&
          Utils.startsWith(questions[idxQuestions].getPKey(), BLConstants.HISTORICAL_QUESTION_PKEY_PREFIX)) {
        newHistoricalQuestionKey = PKey.next();
        historicalQuestionKeyMapping.add(questions[idxQuestions].getPKey(), newHistoricalQuestionKey);
        questions[idxQuestions].setPKey(newHistoricalQuestionKey);
      } else if (questions[idxQuestions].getDone() == "0" || questions[idxQuestions].getVisible() == "0") {
        // Visit_Job__c records are pre-generated for all questions.
        // Unanswered Local___xxx items are historical presetting copies from a previous visit —
        // reset to STATE.NEW so they are not written back as updates to the previous visit's records.
        // All other unanswered or invisible items are deleted to prevent null records being persisted.
        if (questions[idxQuestions].getDone() == "0" && Utils.startsWith(questions[idxQuestions].getPKey(), BLConstants.HISTORICAL_QUESTION_PKEY_PREFIX) &&
            (questions[idxQuestions].getObjectStatus() === 1 || questions[idxQuestions].getObjectStatus() === 5 || questions[idxQuestions].getObjectStatus() === 13)) {
          questions[idxQuestions].setObjectStatus(1);
        } else {
          questions[idxQuestions].delete();
        }
      } else if (questions[idxQuestions].getDataType() === "Date" && questions[idxQuestions].getValue() === Utils.getMinDate()) {
        questions[idxQuestions].setValue(" ");
      }
    }
    me.getLoQuestions().resumeListRefresh(true);
    promises.push(Facade.saveListAsync(me.getLoQuestions()));
    if (Utils.isDefined(me.getLoHistoricalProducts())) {
      promises.push(Facade.saveListAsync(me.getLoHistoricalProducts()));
    }
  }
}

var phasesPromise;
if (Utils.isCoreMode()) {
  // Run the Core save phases strictly one after another. This sequencing is a genuine
  // in-memory DATA dependency, not a transaction-ordering workaround: the surveys phase
  // stamps resolved AssessmentTask ids onto the shared LoJobDefinitions registry, and the
  // questions phase reads those ids back to reuse the same AT (the predefined-ATD questions
  // path has no DB fallback, so running the phases in parallel would mint duplicate
  // AssessmentTasks for the same ATD). The phases no longer own nested transactions — every
  // write queues into the single shared Facade.__txData buffer and is flushed by the
  // framework's outer save envelope — so sequencing is NOT needed to avoid a commit race.
  // Keep the sequential reduce anyway for the LoJobDefinitions dependency above; do NOT
  // revert to a parallel when.all fan-out.
  phasesPromise = corePhases.reduce(function(chain, phaseThunk) {
    return chain.then(function() { return phaseThunk(); });
  }, when.resolve());
} else {
  phasesPromise = when.all(promises);
}

var promise = phasesPromise
.then(function() {
  // Historic products queue their writes (Assortment + StoreAssortment + AssortmentProduct)
  // via BeforeSaveAsync into the same shared __txData buffer; the framework's outer save
  // envelope flushes them. No nested commit here — a nested commit previously existed only to
  // drain the buffer that the now-removed phase commits kept clearing.
  if (Utils.isCoreMode() && Utils.isDefined(me.getLoHistoricalProducts())) {
    return me.getLoHistoricalProducts().saveAsync();
  }
})
.then(function() {
  // Return both re-point maps: historicalQuestionKeyMapping (legacy carry-forward + Core
  // historical re-key) and pictureParentRemapping (Core ATI-fallback slot → minted RVKPI id).
  // BoCall.SaveAsync consults both when re-pointing question attachments after save.
  return {
    historicalQuestionKeyMapping: historicalQuestionKeyMapping,
    pictureParentRemapping: pictureParentRemapping,
    deletedAtcdIds: deletedAtcdIds,
  };
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}