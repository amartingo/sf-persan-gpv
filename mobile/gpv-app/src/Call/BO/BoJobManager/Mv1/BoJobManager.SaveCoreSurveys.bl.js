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
 * @function saveCoreSurveys
 * @this BoJobManager
 * @kind businessobject
 * @async
 * @namespace CORE
 * @param {LoSurveys} loSurveysRef - List of survey items
 * @param {Array} surveyDeletedRvkpiIds - Shared accumulator; each un-answered survey's deleted RetailVisitKpi id is pushed so the later questions phase can clean up a standard AT left empty by a survey un-answer.
 * @returns promise
 * @description Saves product-related surveys in Core mode. Creates AssessmentTasks, saves RVKPIs with typed values, and handles AIV for Toggle questions. Queues all writes into the shared transaction buffer; the framework's outer save envelope commits them.
 */
function saveCoreSurveys(loSurveysRef, surveyDeletedRvkpiIds){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  var clbStatusToAtStatus = {};
  clbStatusToAtStatus[BLConstants.VISIT.STATUS_PLANNED] =
    BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED;
  clbStatusToAtStatus[BLConstants.VISIT.STATUS_INPROGRESS] =
    BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS;
  clbStatusToAtStatus[BLConstants.VISIT.STATUS_COMPLETED] =
    BLConstants.ASSESSMENT_TASK.STATUS_COMPLETED;
  clbStatusToAtStatus[BLConstants.VISIT.STATUS_CANCELLED] =
    BLConstants.ASSESSMENT_TASK.STATUS_CANCELLED;
  var jobDefDataSource =
    AppManager.getDataSourceByDataSourceName("DsBoJobManager");

  // Reset unanswered dirty surveys
  me.resetUnansweredSurveys(loSurveysRef);

  // Build AT creation plan and collect answered surveys
  var atCreationPlan = {};
  var answeredSurveys = [];
  var surveysToUnanswer = [];
  loSurveysRef.getAllItems().forEach(function (survey) {
    if (
      survey.getDone() == "1" &&
      survey.getObjectStatus() !== STATE.PERSISTED
    ) {
      AppLog.info(
        "BoJobManager.SaveCoreSurveys [StdAct Classify] pKey=" +
          survey.getPKey() +
          " jobListPKey=" +
          survey.getJobListPKey() +
          " jobDefListPKey=" +
          survey.getJobDefListPKey() +
          " jobDefinitionMetaPKey=" +
          survey.getJobDefinitionMetaPKey() +
          " prdMainPKey=" +
          survey.getPrdMainPKey(),
      );
      if (Utils.isEmptyString(survey.getJobListPKey())) {
        var atdPKey = survey.getJobDefListPKey();
        if (
          Utils.isEmptyString(atdPKey) &&
          Utils.isDefined(me.getLoJobDefinitions())
        ) {
          var stdAtdItems = me
            .getLoJobDefinitions()
            .getItemsByParamArray([
              { standardJobs: "1" },
              { jobDefinitionMetaPKey: survey.getJobDefinitionMetaPKey() },
            ]);
          if (stdAtdItems.length > 0) {
            atdPKey = stdAtdItems[0].getJobDefListPKey();
            survey.setJobDefListPKey(atdPKey);
          }
        }
        // Reuse an existing AT if LoJobDefinitions already carries one for this ATD
        if (
          !Utils.isEmptyString(atdPKey) &&
          Utils.isDefined(me.getLoJobDefinitions())
        ) {
          var existingAtDefs = me
            .getLoJobDefinitions()
            .getItemsByParamArray([
              { jobDefListPKey: atdPKey },
              { jobListPKey: " ", op: "NE" },
            ]);
          if (existingAtDefs.length > 0) {
            survey.setJobListPKey(existingAtDefs[0].getJobListPKey());
            AppLog.info(
              "BoJobManager.SaveCoreSurveys [StdAct Reuse-AT] pKey=" +
                survey.getPKey() +
                " reusing AT=" +
                existingAtDefs[0].getJobListPKey() +
                " from LoJobDefinitions",
            );
          }
        }
        if (
          !Utils.isEmptyString(atdPKey) &&
          Utils.isEmptyString(survey.getJobListPKey())
        ) {
          if (!atCreationPlan.hasOwnProperty(atdPKey)) {
            atCreationPlan[atdPKey] = {
              newAtId: PKey.next(),
              representative: survey,
            };
          }
          survey.setJobListPKey(atCreationPlan[atdPKey].newAtId);
        }
      }
      if (Utils.isEmptyString(survey.getJobListPKey())) {
        // Answer is dropped: no AssessmentTask could be resolved or planned (no jobDefListPKey and
        // no standardJobs="1" ATD for this jobDefinitionMetaPKey). Logged only - there is nothing
        // the user can do mid-visit; the identifiers below are what support needs to trace it.
        AppLog.warn(
          "BoJobManager.SaveCoreSurveys [StdAct SKIP] pKey=" +
            survey.getPKey() +
            " no jobListPKey resolved — skipping; answer not persisted. jobDefinitionMetaPKey=" +
            survey.getJobDefinitionMetaPKey() +
            " jobDefListPKey=" +
            survey.getJobDefListPKey() +
            " prdMainPKey=" +
            survey.getPrdMainPKey() +
            " posId=" +
            survey.getPosId() +
            " manual=" +
            survey.getManual() +
            " value=" +
            survey.getValue(),
        );
        return;
      }
      answeredSurveys.push(survey);
    } else if (
      survey.getDone() == "0" &&
      !Utils.isEmptyString(survey.getRvkpiPKey())
    ) {
      // a previously-persisted survey blanked this session (OnSurveyChanged set
      // done "1"->"0") must have its backing RetailVisitKpi (+ child AIV for a Toggle) DELETED,
      // mirroring the questions un-answer path in SaveCoreQuestions. Surveys have NO `visible`
      // property, so there is no "|| visible=='0'" clause. The rvkpiPKey guard skips LastValue
      // carry-forwards (no current RVKPI) so they are only reset by resetUnansweredSurveys,
      // never deleted here.
      //
      // Deliberately do NOT restore the survey's in-memory value back to its last value
      // here. Doing so confuses the end user: they blanked the survey to un-answer it,
      // and re-presetting the last value in-session makes it look answered/saved again. This is
      // where surveys differ from Store Questions: a question has a `done` flag that tells the
      // user whether it is actually stored, so a carry-forward preset is unambiguous. Surveys
      // have no such flag — if we reset the value in-session, the user cannot tell that it was
      // blanked and not stored. (Note: once the user leaves the editing context of the visit
      // entirely — Store Cockpit — and re-enters it, the preset system loads the last value
      // again; that is intended behaviour. What we avoid here is the in-session reset that
      // makes a just-blanked survey look answered again.) Leave the blanked value as-is.
      surveysToUnanswer.push(survey);
    }
  });

  // DELETE the RetailVisitKpi (and child AIV for a Toggle) for each survey un-answered
  // this session. Children-first (AIV then RVKPI), mirroring the SaveCoreQuestions un-answer pass.
  // These putTrackedObjectInTransaction calls queue synchronously into the shared Facade.__txData
  // buffer; the outer save envelope flushes them.
  var unanswerDeletePromises = [];
  surveysToUnanswer.forEach(function (survey) {
    var rvkpiId = survey.getRvkpiPKey();
    if (
      survey.getDataType() === "Toggle" &&
      !Utils.isEmptyString(survey.getAivPKey())
    ) {
      AppLog.info(
        "BoJobManager.SaveCoreSurveys [AIV DELETE — survey un-answered] aivPKey=" +
          survey.getAivPKey() + " rvkpiId=" + rvkpiId,
      );
      unanswerDeletePromises.push(
        Facade.putTrackedObjectInTransaction({
          name: "AssessmentIndValue",
          idAttribute: "Id",
          idProperty: "pKey",
          mapping: { pKey: "Id" },
          changeType: "D",
          data: { pKey: survey.getAivPKey() },
        }),
      );
    }
    AppLog.info(
      "BoJobManager.SaveCoreSurveys [RVKPI DELETE — survey un-answered] rvkpiId=" +
        rvkpiId + " pKey=" + survey.getPKey() + " done=" + survey.getDone(),
    );
    unanswerDeletePromises.push(
      Facade.putTrackedObjectInTransaction({
        name: "RetailVisitKpi",
        idAttribute: "Id",
        idProperty: "pKey",
        mapping: { pKey: "Id" },
        changeType: "D",
        data: { pKey: rvkpiId },
      }),
    );
    // Record the deleted RVKPI id for the questions phase's standard-AT cleanup. That phase
    // runs after all survey phases and owns the AtWithSiblingsForRvkpi survivor check; a
    // standard AT whose only occupant was this survey must be deleted there (mirrors the
    // question un-answer path). rvkpiId is the pre-scrub current-visit id (non-empty — the
    // classify guard required a non-empty rvkpiPKey).
    if (Utils.isDefined(surveyDeletedRvkpiIds) && !Utils.isEmptyString(rvkpiId)) {
      surveyDeletedRvkpiIds.push(rvkpiId);
    }
    // Clear in-memory back-fill so a same-session re-answer re-enters INSERT instead of UPDATE on
    // the now-deleted RVKPI, and re-mint pKey so no stale identity survives.
    survey.setObjectStatusFrozen(true);
    survey.setRvkpiPKey(" ");
    survey.setPKey(PKey.next());
    if (!Utils.isEmptyString(survey.getAivPKey())) {
      survey.setAivPKey(" ");
    }
    survey.setObjectStatusFrozen(false);
  });

  var promise;
  if (
    answeredSurveys.length === 0 &&
    Object.keys(atCreationPlan).length === 0
  ) {
    // nothing to insert/update — but still await the un-answer deletes collected
    // above so a blank-only ("un-answer") save flushes the stale RVKPI/AIV deletions.
    promise = when.all(unanswerDeletePromises);
  } else {
    promise = when
      .all([
        BoFactory.createObjectAsync("BoSfHelper", {}),
        Facade.getListAsync(LO_DATATYPESFORPICKLISTCACHE, {}),
      ])
      .then(function (prereqs) {
        var helper = prereqs[0];
        var loPicklistCache = prereqs[1];

        var atdPKeys = Object.keys(atCreationPlan);
        var taskTypeFetches = atdPKeys.map(function (atdPKey) {
          var taskTypeStmt = jobDefDataSource.getCustomStatement(
            "AssessmentTaskDefinitionTaskType",
          )({ atdPKey: atdPKey });
          var existingAtStmt = jobDefDataSource.getCustomStatement(
            "ExistingAssessmentTaskForVisit",
          )({
            atdPKey: atdPKey,
            clbMainPKey: me.getClbMainPKey(),
          });
          return Facade.executeQueries([taskTypeStmt, existingAtStmt]).then(
            function (result) {
              var taskType =
                result[0] && result[0][0]
                  ? result[0][0].TaskType
                  : "ConductInStoreSurveys";
              AppLog.info(
                "BoJobManager.SaveCoreSurveys [StdAct ATD lookup] atdPKey=" +
                  atdPKey +
                  " taskType=" +
                  taskType,
              );
              atCreationPlan[atdPKey].taskType = taskType;
              // If an AT already exists in the DB for this ATD+visit, reuse it
              if (result[1] && result[1][0] && result[1][0].Id) {
                var existingAtId = result[1][0].Id;
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct Reuse-AT DB] atdPKey=" +
                    atdPKey +
                    " existingAtId=" +
                    existingAtId,
                );
                atCreationPlan[atdPKey].existingAtId = existingAtId;
                // Back-fill the resolved AT Id onto all surveys in this plan
                loSurveysRef.getAllItems().forEach(function (survey) {
                  if (
                    survey.getJobDefListPKey() === atdPKey &&
                    Utils.isEmptyString(survey.getJobListPKey())
                  ) {
                    survey.setObjectStatusFrozen(true);
                    survey.setJobListPKey(existingAtId);
                    survey.setObjectStatusFrozen(false);
                  }
                });
                // Also back-fill answeredSurveys that were assigned the local newAtId
                answeredSurveys.forEach(function (survey) {
                  if (
                    survey.getJobListPKey() === atCreationPlan[atdPKey].newAtId
                  ) {
                    survey.setObjectStatusFrozen(true);
                    survey.setJobListPKey(existingAtId);
                    survey.setObjectStatusFrozen(false);
                  }
                });
              }
            },
          );
        });

        return when.all(taskTypeFetches).then(function () {
          // No nested transaction: all AT/RVKPI/AIV writes below queue into the single shared
          // Facade.__txData buffer, which the framework's outer save envelope flushes. A nested
          // startTransaction/commit here would clear that shared buffer and could drain a sibling
          // phase's still-uncommitted writes.

          // INSERT AssessmentTasks — skip if DB already has one for this ATD+visit
          var atSaves = atdPKeys.map(function (atdPKey) {
            var plan = atCreationPlan[atdPKey];
            var rep = plan.representative;
            var atStatus =
              clbStatusToAtStatus[me.getClbStatus()] ||
              BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED;
            if (plan.existingAtId) {
              AppLog.info(
                "BoJobManager.SaveCoreSurveys [StdAct AT SKIP-existing] atdPKey=" +
                  atdPKey +
                  " existingAtId=" +
                  plan.existingAtId,
              );
              return when.resolve();
            }
            AppLog.info(
              "BoJobManager.SaveCoreSurveys [StdAct AT INSERT] atdPKey=" +
                atdPKey +
                " atId=" +
                plan.newAtId +
                " taskType=" +
                plan.taskType +
                " status=" +
                atStatus,
            );
            var origStatus = rep.getObjectStatus();
            rep.setObjectStatus(STATE.NEW);
            return helper
              .saveTrackedObjectWithMapping(
                rep,
                {
                  tableName: "AssessmentTask",
                  idColumn: "Id",
                  idProperty: "pKey",
                  columnMapping: {},
                },
                [
                  { name: "pKey", dsColumn: "Id", value: plan.newAtId },
                  {
                    name: "jobDefListPKey",
                    dsColumn: "AssessmentTaskDefinitionId",
                    value: atdPKey,
                  },
                  {
                    name: "clbMainPKey",
                    dsColumn: "ParentId",
                    value: rep.getClbMainPKey(),
                  },
                  {
                    name: "jobDefinitionListText",
                    dsColumn: "Name",
                    value: rep.getJobDefinitionListText(),
                  },
                  {
                    name: "description",
                    dsColumn: "Description",
                    value: rep.getJobDefinitionListText(),
                  },
                  {
                    name: "taskType",
                    dsColumn: "TaskType",
                    value: plan.taskType,
                  },
                  { name: "status", dsColumn: "Status", value: atStatus },
                  {
                    name: "bpaMainPKey",
                    dsColumn: "PartyReferenceRecordId",
                    value: me.getBpaMainPKey(),
                  },
                  {
                    name: "ownerPKey",
                    dsColumn: "AssignedToId",
                    value: me.getOwnerPKey(),
                  },
                  {
                    name: "internalOrgUnitId",
                    dsColumn: "InternalOrganizationUnitId",
                    value:
                      ApplicationContext.get("user").getInternalOrgUnitId(),
                  },
                  {
                    name: "startTime",
                    dsColumn: "StartTime",
                    // Stamp StartTime from the visit's reference date, not "now". Block 1 in
                    // DsLoQuestions_sfc reads question slots only when StartTime <= validFrom
                    // (the visit date); "now" back-dates a past visit past its own window and drops
                    // its answers.
                    value: Utils.convertFullDate2Ansi(me.getReferenceDate()),
                  },
                ],
              )
              .then(function (result) {
                rep.setObjectStatus(origStatus);
                return result;
              });
          });

          return when.all(atSaves).then(function () {
            // Sync unanswered survey items so a second answered question for the same ATD
            // in the same session reuses this AT instead of creating a duplicate.
            // Use the DB-resolved existingAtId when the reuse lookup hit — plan.newAtId is a
            // phantom local id in that case (its INSERT was skipped), so stamping it here would
            // seed a still-unanswered survey with an AT that never gets persisted. When that
            // survey is later answered, the classify loop sees a non-empty jobListPKey and skips
            // AT resolve/create entirely, orphaning the RVKPI (blank/dangling AssessmentTaskId).
            loSurveysRef.getAllItems().forEach(function (survey) {
              if (Utils.isEmptyString(survey.getJobListPKey())) {
                var plan = atCreationPlan[survey.getJobDefListPKey()];
                if (plan) {
                  survey.setObjectStatusFrozen(true);
                  survey.setJobListPKey(plan.existingAtId || plan.newAtId);
                  survey.setObjectStatusFrozen(false);
                }
              }
            });

            // Stamp resolved AT Ids onto LoJobDefinitions so the Reuse-AT guard in the
            // classify loop can find them on the next save within the same session.
            // As above, prefer the DB-resolved existingAtId over the phantom newAtId.
            if (Utils.isDefined(me.getLoJobDefinitions())) {
              me.getLoJobDefinitions()
                .getAllItems()
                .forEach(function (jobDef) {
                  var plan = atCreationPlan[jobDef.getJobDefListPKey()];
                  if (plan) {
                    jobDef.setJobListPKey(plan.existingAtId || plan.newAtId);
                  }
                });
            }

            // INSERT or UPDATE RetailVisitKpi with typed values + AIV for Toggle.
            // Per-record RVKPI/AIV outcomes are logged individually and also tallied into
            // rvkpiStats/aivStats so a per-phase summary line is emitted (below) alongside
            // the per-record lines.
            var rvkpiStats = { inserted: 0, updated: 0, skipped: 0 };
            var aivStats = { inserted: 0, updated: 0 };
            var rvkpiSaves = answeredSurveys.map(function (survey) {
              var dataType = survey.getDataType();
              var value = survey.getValue();
              var responseType =
                survey.getManual() === "1" ? "Manual" : "Preset";
              // Decide INSERT vs UPDATE from a DB fact, not from in-memory state. rvkpiPKey is a
              // derived datasource attribute carrying the current-visit RetailVisitKpi.Id (empty when
              // no RVKPI exists yet for this slot). This is datatype-agnostic and immune to the
              // in-memory NEW bit being dropped when the item is reloaded on reopen (objectStatus 6→5),
              // which otherwise misroutes a freshly-answered survey to UPDATE and orphans the RVKPI.
              var isNewRvkpi = Utils.isEmptyString(survey.getRvkpiPKey());

              var boolVal = null,
                intVal = null,
                decVal = null,
                strVal = null;
              if (dataType === "NullableBoolean") {
                // Value can arrive in multiple forms across the lifecycle (Toggle UI "1"/"0",
                // DB-reloaded "True"/"False", local-INSERT "true"/"false"). normalizeNullableBoolean
                // canonicalizes any non-empty form to "true"/"false". The empty/unanswered case is
                // persisted as SQL null (not "false") so the tri-state model round-trips: a cleared
                // NullableBoolean carries " " in-memory (OnQuestionChanged coalesces the control's
                // null to " "), which is emptyString here and maps back to a null ActualBooleanValue.
                // The load COALESCE default (' ') then re-surfaces that null as a blank third state,
                // keeping "never answered / cleared" distinct from an explicit "False". Writing null
                // into the typed column is idiomatic — every non-matching typed column below is already
                // passed as null on each RVKPI save. Explicit True/False are non-empty and normalize
                // directly, so a real answer is never lost to the null case.
                boolVal = Utils.isEmptyString(value)
                  ? null
                  : BLUtils.normalizeNullableBoolean(value);
              } else if (dataType !== "Toggle") {
                if (dataType === "Decimal") {
                  decVal = value;
                } else if (dataType === "Number") {
                  intVal = value;
                } else if (dataType !== "Date") {
                  strVal = value;
                }
              }

              // Derive typed target values from survey.targetValue using the same dataType routing.
              var targetValue = survey.getTargetValue();
              var tgtBoolVal = null,
                tgtIntVal = null,
                tgtDecVal = null,
                tgtStrVal = null,
                tgtDateTimeVal = null;
              if (!Utils.isEmptyString(targetValue)) {
                if (dataType === "NullableBoolean") {
                  // targetValue is already known non-empty here (guarded above), so normalize directly.
                  tgtBoolVal = BLUtils.normalizeNullableBoolean(targetValue);
                } else if (dataType !== "Toggle") {
                  if (dataType === "Decimal") {
                    tgtDecVal = targetValue;
                  } else if (dataType === "Number") {
                    tgtIntVal = targetValue;
                  } else if (dataType === "Date") {
                    tgtDateTimeVal = targetValue;
                  } else {
                    tgtStrVal = targetValue;
                  }
                }
              }

              var rvkpiSave;
              if (isNewRvkpi && dataType === "Toggle") {
                survey.setPKey(PKey.next());
                // Back-fill rvkpiPKey so a second save in the same session routes to UPDATE (not a
                // duplicate INSERT) — GetSurveys does not re-run on reopen within the same visit.
                survey.setRvkpiPKey(survey.getPKey());
                rvkpiStats.inserted++;
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct RVKPI INSERT] rvkpiId=" +
                    survey.getPKey() +
                    " dataType=" +
                    dataType +
                    " atId=" +
                    survey.getJobListPKey(),
                );
                rvkpiSave = Facade.putTrackedObjectInTransaction({
                  name: "RetailVisitKpi",
                  idAttribute: "Id",
                  idProperty: "pKey",
                  mapping: {
                    pKey: "Id",
                    atId: "AssessmentTaskId",
                    aidId: "AssessmentIndDefinitionId",
                    visitId: "VisitId",
                    productId: "ProductId",
                    // M2C_TODO_INSTORELOCATION_REPLACE --> (Revisit in R266 when new POS table is available)
                    // "posId":        "InStoreLocationId",
                    responseType: "ResponseType",
                    tgtBoolVal: "TargetBooleanValue",
                    tgtIntVal: "TargetIntegerValue",
                    tgtDecVal: "TargetDecimalValue",
                    tgtStrVal: "TargetStringValue",
                    tgtDateTimeVal: "TargetDateTimeValue",
                  },
                  changeType: "N",
                  data: {
                    pKey: survey.getPKey(),
                    atId: survey.getJobListPKey(),
                    aidId: survey.getJobDefinitionMetaPKey(),
                    visitId: survey.getClbMainPKey(),
                    productId: survey.getPrdMainPKey(),
                    // M2C_TODO_INSTORELOCATION_REPLACE --> (Revisit in R266 when new POS table is available)
                    // "posId":        survey.getPosId(),
                    responseType: responseType,
                    tgtBoolVal: tgtBoolVal,
                    tgtIntVal: tgtIntVal,
                    tgtDecVal: tgtDecVal,
                    tgtStrVal: tgtStrVal,
                    tgtDateTimeVal: tgtDateTimeVal,
                  },
                });
              } else if (isNewRvkpi) {
                survey.setPKey(PKey.next());
                // Back-fill rvkpiPKey so a second save in the same session routes to UPDATE (not a
                // duplicate INSERT) — GetSurveys does not re-run on reopen within the same visit.
                survey.setRvkpiPKey(survey.getPKey());
                rvkpiStats.inserted++;
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct RVKPI INSERT] rvkpiId=" +
                    survey.getPKey() +
                    " dataType=" +
                    dataType +
                    " atId=" +
                    survey.getJobListPKey(),
                );
                rvkpiSave = Facade.putTrackedObjectInTransaction({
                  name: "RetailVisitKpi",
                  idAttribute: "Id",
                  idProperty: "pKey",
                  mapping: {
                    pKey: "Id",
                    atId: "AssessmentTaskId",
                    aidId: "AssessmentIndDefinitionId",
                    visitId: "VisitId",
                    productId: "ProductId",
                    // M2C_TODO_INSTORELOCATION_REPLACE --> (Revisit in R266 when new POS table is available)
                    // "posId":        "InStoreLocationId",
                    boolVal: "ActualBooleanValue",
                    intVal: "ActualIntegerValue",
                    decVal: "ActualDecimalValue",
                    strVal: "ActualStringValue",
                    dateTimeVal: "ActualDateTimeValue",
                    responseType: "ResponseType",
                    tgtBoolVal: "TargetBooleanValue",
                    tgtIntVal: "TargetIntegerValue",
                    tgtDecVal: "TargetDecimalValue",
                    tgtStrVal: "TargetStringValue",
                    tgtDateTimeVal: "TargetDateTimeValue",
                  },
                  changeType: "N",
                  data: {
                    pKey: survey.getPKey(),
                    atId: survey.getJobListPKey(),
                    aidId: survey.getJobDefinitionMetaPKey(),
                    visitId: survey.getClbMainPKey(),
                    productId: survey.getPrdMainPKey(),
                    // M2C_TODO_INSTORELOCATION_REPLACE --> (Revisit in R266 when new POS table is available)
                    // "posId":        survey.getPosId(),
                    boolVal: boolVal,
                    intVal: intVal,
                    decVal: decVal,
                    strVal: strVal,
                    dateTimeVal: dataType === "Date" ? value : null,
                    responseType: responseType,
                    tgtBoolVal: tgtBoolVal,
                    tgtIntVal: tgtIntVal,
                    tgtDecVal: tgtDecVal,
                    tgtStrVal: tgtStrVal,
                    tgtDateTimeVal: tgtDateTimeVal,
                  },
                });
              } else if (dataType === "Toggle") {
                // Existing RVKPI, Toggle — answer lives in AIV; RVKPI needs no typed-value UPDATE
                rvkpiStats.skipped++;
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct RVKPI SKIP-UPDATE Toggle] rvkpiId=" +
                    survey.getPKey(),
                );
                rvkpiSave = when.resolve(null);
              } else {
                // Target values are immutable once loaded by GetSurveys
                // so UPDATE intentionally omits Target*Value columns
                // the persisted values from the INSERT are still correct.
                rvkpiStats.updated++;
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct RVKPI UPDATE] rvkpiId=" +
                    survey.getPKey() +
                    " dataType=" +
                    dataType,
                );
                rvkpiSave = Facade.putTrackedObjectInTransaction({
                  name: "RetailVisitKpi",
                  idAttribute: "Id",
                  idProperty: "pKey",
                  mapping: {
                    pKey: "Id",
                    boolVal: "ActualBooleanValue",
                    intVal: "ActualIntegerValue",
                    decVal: "ActualDecimalValue",
                    strVal: "ActualStringValue",
                    dateTimeVal: "ActualDateTimeValue",
                    responseType: "ResponseType",
                  },
                  changeType: "U",
                  data: {
                    pKey: survey.getPKey(),
                    boolVal: boolVal,
                    intVal: intVal,
                    decVal: decVal,
                    strVal: strVal,
                    dateTimeVal: dataType === "Date" ? value : null,
                    responseType: responseType,
                  },
                });
              }

              return rvkpiSave.then(function () {
                if (dataType !== "Toggle") {
                  survey.setObjectStatus(STATE.PERSISTED);
                  return when.resolve();
                }
                // Toggle — INSERT or UPDATE AssessmentIndValue
                var rawToggleId = survey.getToggleId();
                var toggleId = Utils.startsWith(rawToggleId, "Dom")
                  ? rawToggleId
                  : "Dom" + rawToggleId;
                var selectedCode = value;
                var existingAivPKey = survey.getAivPKey();
                var matchedAidvPKey = me.lookupAidvPKeyInCache(
                  loPicklistCache,
                  toggleId,
                  selectedCode,
                );
                if (!matchedAidvPKey) {
                  if (!Utils.isEmptyString(selectedCode)) {
                    AppLog.info(
                      "BoJobManager.SaveCoreSurveys [Surveys][AIV][SKIP] visitId=" +
                        me.getClbMainPKey() +
                        " toggleId=" +
                        toggleId +
                        " code=" +
                        selectedCode +
                        " AIDV not in cache for RVKPI " +
                        survey.getPKey(),
                    );
                  }
                  survey.setObjectStatus(STATE.PERSISTED);
                  return when.resolve();
                }
                var aivPromise;
                var newAivId = null;
                if (Utils.isEmptyString(existingAivPKey)) {
                  newAivId = PKey.next();
                  aivStats.inserted++;
                  AppLog.info(
                    "BoJobManager.SaveCoreSurveys [StdAct AIV INSERT] aivId=" +
                      newAivId +
                      " rvkpiId=" +
                      survey.getPKey() +
                      " aidvId=" +
                      matchedAidvPKey,
                  );
                  aivPromise = Facade.putTrackedObjectInTransaction({
                    name: "AssessmentIndValue",
                    idAttribute: "Id",
                    idProperty: "aivId",
                    mapping: {
                      aivId: "Id",
                      aivSourceId: "SourceObjectId",
                      aivAidvId: "AssessmentIndDefinedValueId",
                    },
                    changeType: "N",
                    data: {
                      aivId: newAivId,
                      aivSourceId: survey.getPKey(),
                      aivAidvId: matchedAidvPKey,
                    },
                  });
                } else {
                  aivStats.updated++;
                  AppLog.info(
                    "BoJobManager.SaveCoreSurveys [StdAct AIV UPDATE] aivId=" +
                      existingAivPKey +
                      " rvkpiId=" +
                      survey.getPKey() +
                      " newAidvId=" +
                      matchedAidvPKey,
                  );
                  aivPromise = Facade.putTrackedObjectInTransaction({
                    name: "AssessmentIndValue",
                    idAttribute: "Id",
                    idProperty: "aivPKey",
                    mapping: {
                      aivPKey: "Id",
                      aivAidvId: "AssessmentIndDefinedValueId",
                    },
                    changeType: "U",
                    data: {
                      aivPKey: existingAivPKey,
                      aivAidvId: matchedAidvPKey,
                    },
                  });
                }
                return aivPromise.then(function () {
                  // Stamp newAivId onto the in-memory survey item. GetSurveys does not
                  // re-run on subsequent reopens within the same visit session, so without
                  // this back-fill the next save would re-enter the INSERT branch and
                  // create a duplicate AIV row for the same RVKPI.
                  if (!Utils.isEmptyString(newAivId)) {
                    survey.setAivPKey(newAivId);
                  }
                  survey.setObjectStatus(STATE.PERSISTED);
                });
              });
            });

            return when.all(rvkpiSaves).then(function () {
              AppLog.info(
                "BoJobManager.SaveCoreSurveys [StdAct RVKPI] visitId=" +
                  me.getClbMainPKey() +
                  " inserted=" +
                  rvkpiStats.inserted +
                  " updated=" +
                  rvkpiStats.updated +
                  " skipped=" +
                  rvkpiStats.skipped,
              );
              if (aivStats.inserted > 0 || aivStats.updated > 0) {
                AppLog.info(
                  "BoJobManager.SaveCoreSurveys [StdAct AIV] visitId=" +
                    me.getClbMainPKey() +
                    " inserted=" +
                    aivStats.inserted +
                    " updated=" +
                    aivStats.updated,
                );
              }
            });
          }); // end AT saves
        });
      }); // end when.all([helper, picklistCache])

    // Defensive parity: the un-answer deletes are enqueued synchronously in the forEach above
    // (putTrackedObjectInTransaction buffers immediately), so they are already staged regardless
    // of which branch ran. The if-branch awaits them explicitly; fold them into the else-branch's
    // promise too so both paths resolve only after the deletes are accounted for — no behavior
    // change today, but robust if the framework ever makes buffering async.
    promise = when.all([promise, when.all(unanswerDeletePromises)]);
  }

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
