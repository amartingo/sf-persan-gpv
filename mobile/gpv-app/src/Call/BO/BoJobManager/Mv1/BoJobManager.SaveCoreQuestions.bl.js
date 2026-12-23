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
 * @function saveCoreQuestions
 * @this BoJobManager
 * @kind businessobject
 * @async
 * @namespace CORE
 * @param {Array} questions - Array of question items from LoQuestions
 * @param {Dictionary} historicalQuestionKeyMapping - Dictionary to track historical pKey reassignments
 * @param {Dictionary} pictureParentRemapping - Dictionary to track ATI-fallback slot pKey → minted RVKPI id re-points (picture parents)
 * @param {Object} visitStatusToAtStatusMap - Map of visit status codes to AT status codes
 * @param {Array} surveyDeletedRvkpiIds - RVKPI ids deleted by the survey un-answer phase(s) this save; folded into the standard-AT emptiness cleanup so an AT whose sole occupant was an un-answered survey is deleted here.
 * @param {Array} deletedAtcdIds - Array to collect AssessmentTaskContentDocument ids deleted by the un-answer path, so BoCall.SaveAsync can keep the attachment save from re-deleting the same ATCD
 * @returns promise
 * @description Saves Core-mode questions: historical pKey fixing, AT creation, RVKPI saves with typed values, and AIV for Toggle questions. Queues all writes into the shared transaction buffer; the framework's outer save envelope commits them.
 */
function saveCoreQuestions(questions, historicalQuestionKeyMapping, pictureParentRemapping, visitStatusToAtStatusMap, surveyDeletedRvkpiIds, deletedAtcdIds){
  var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  var boSfHelperPromise = BoFactory.createObjectAsync("BoSfHelper", {});
  var picklistCachePromise = Facade.getListAsync(
    LO_DATATYPESFORPICKLISTCACHE,
    {},
  );

  var promise = when
    .all([boSfHelperPromise, picklistCachePromise])
    .then(function (prereqs) {
      var helper = prereqs[0];
      var loPicklistCache = prereqs[1];
      var jobDefDataSource =
        AppManager.getDataSourceByDataSourceName("DsBoJobManager");

      // Set of AssessmentTask ids that already belong to the CURRENT visit, derived in-memory from
      // the question list (no DB round-trip). DsLoQuestions Block 1 (current-visit reactive) and
      // Block 3 (manual "Other" AT) emit rows whose jobListPKey is a current-visit AT.Id and whose
      // pKey has NO 'Local___xxx' prefix; Block 2 (LastValue carry-forward) is the only block that
      // emits the 'Local___xxx' prefix and its jobListPKey is a PRIOR visit's AT. So any question
      // NOT prefixed 'Local___xxx' with a non-empty jobListPKey identifies a current-visit AT. The
      // carry-forward re-parenting below uses this to keep a current-visit AT (a sibling question in
      // the same ATD already created it — clearing would risk minting a duplicate AT) while still
      // clearing a stale prior-visit AT so the answer re-parents to the current visit.
      var currentVisitAtIds = {};
      for (var iCurAt = 0; iCurAt < questions.length; iCurAt++) {
        var qAt = questions[iCurAt];
        if (
          !Utils.startsWith(
            qAt.getPKey(),
            BLConstants.HISTORICAL_QUESTION_PKEY_PREFIX,
          ) &&
          !Utils.isEmptyString(qAt.getJobListPKey())
        ) {
          currentVisitAtIds[qAt.getJobListPKey()] = true;
        }
      }

      me.getLoQuestions().suspendListRefresh();

      var atCreationPlan = {};
      var answeredQuestions = [];
      // Done-flag uncheck: persisted questions that have been un-answered (done=="0") or hidden
      // (visible=="0") in this session — their previously-saved RetailVisitKpi must be DELETED
      // below (see the delete pass after the collect loop).
      var questionsToUnanswer = [];
      var manualQuestionsToRemove = [];
      // Manually-added questions all share one synthetic plan key. The plan is keyed by
      // ATD pKey for predefined questions; for manual questions there is no ATD, so we
      // use a sentinel and supply NULL for AssessmentTaskDefinitionId at INSERT time.
      // The sentinel cannot collide with a real Salesforce Id: SF Ids are 15- or 18-char
      // alphanumeric tokens with no leading/trailing underscores.
      var MANUAL_PLAN_KEY = "__OTHER__";

      questions.forEach(function (question) {
        // Fix historical pKey prefix
        if (
          question.getDone() == "1" &&
          question.getVisible() == "1" &&
          Utils.startsWith(
            question.getPKey(),
            BLConstants.HISTORICAL_QUESTION_PKEY_PREFIX,
          )
        ) {
          var newHistKey = PKey.next();
          historicalQuestionKeyMapping.add(question.getPKey(), newHistKey);
          question.setPKey(newHistKey);
          // A LastValue-preset carry-forward (DsLoQuestions Block 2) arrives with jobListPKey =
          // the PRIOR visit's AssessmentTask.Id (RetailVisitKpi.AssessmentTaskId of the previous
          // completed visit). If left as-is, the AT-creation gate below (isEmptyString check) is
          // skipped, so no AssessmentTask is created for the current visit and the new RVKPI ends
          // up parented — via AssessmentTask.ParentId — to the previous visit. DsLoQuestions Block 1
          // filters on AssessmentTask.ParentId = current visit, so that answer becomes invisible in
          // the current visit's question list. Clear the stale jobListPKey (frozen to avoid marking
          // the item dirty) so the existing create/reuse path mints or reuses an AssessmentTask
          // parented to the current visit (me.getClbMainPKey()).
          //
          // BUT only clear when the carried jobListPKey is NOT a current-visit AT. Once a sibling
          // question in the same ATD has been answered, that ATD's AT already exists for the current
          // visit and Step 4b stamps it onto every job-definition (and hence onto the reloaded
          // carry-forward slot) sharing the ATD. In that case jobListPKey already points at the
          // current visit's AT — clearing it would re-enter the create/reuse path and, if the
          // standard-task reuse lookup misses (standard-task job-defs reload with jobListPKey=' '),
          // mint a DUPLICATE current-visit AT for the ATD. Keep the current-visit AT so the answer
          // stays parented to this visit and the carried value survives on reopen.
          if (!currentVisitAtIds[question.getJobListPKey()]) {
            question.setObjectStatusFrozen(true);
            question.setJobListPKey(" ");
            question.setObjectStatusFrozen(false);
            AppLog.info(
              "BoJobManager.SaveCoreQuestions [Classify] historical question pKey reassigned to=" +
                newHistKey +
                " — cleared carried-over prior-visit jobListPKey to re-parent AT to current visit",
            );
          } else {
            AppLog.info(
              "BoJobManager.SaveCoreQuestions [Classify] historical question pKey reassigned to=" +
                newHistKey +
                " — kept current-visit AT=" +
                question.getJobListPKey() +
                " (sibling question already created it)",
            );
          }
        }

        // Fix min-date sentinel for Date questions
        if (
          question.getDataType() === "Date" &&
          question.getValue() === Utils.getMinDate()
        ) {
          question.setValue(" ");
        }

        if (
          question.getDone() == "1" &&
          question.getVisible() == "1" &&
          question.getObjectStatus() !== STATE.PERSISTED
        ) {
          // Build AT creation plan for questions that have no AssessmentTask yet
          if (Utils.isEmptyString(question.getJobListPKey())) {
            // Manual questions: group under the shared OTHER AT plan instead of an ATD plan.
            var planKey;
            if (question.getManual() === "1") {
              planKey = MANUAL_PLAN_KEY;
            } else {
              var atdPKey = question.getJobDefListPKey();
              if (
                Utils.isEmptyString(atdPKey) &&
                Utils.isDefined(me.getLoJobDefinitions())
              ) {
                var stdAtdItems = me
                  .getLoJobDefinitions()
                  .getItemsByParamArray([
                    { standardJobs: "1" },
                    {
                      jobDefinitionMetaPKey:
                        question.getJobDefinitionMetaPKey(),
                    },
                  ]);
                if (stdAtdItems.length > 0) {
                  atdPKey = stdAtdItems[0].getJobDefListPKey();
                  question.setJobDefListPKey(atdPKey);
                }
              }
              // Reuse an existing AT if LoJobDefinitions already carries one for this ATD —
              // prevents minting a fresh local AT id that would overwrite the real one.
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
                  question.setJobListPKey(existingAtDefs[0].getJobListPKey());
                  AppLog.info(
                    "BoJobManager.SaveCoreQuestions [Reuse-AT] pKey=" +
                      question.getPKey() +
                      " reusing AT=" +
                      existingAtDefs[0].getJobListPKey() +
                      " from LoJobDefinitions",
                  );
                }
              }
              planKey = Utils.isEmptyString(atdPKey) ? null : atdPKey;
            }
            if (planKey && Utils.isEmptyString(question.getJobListPKey())) {
              if (!atCreationPlan.hasOwnProperty(planKey)) {
                atCreationPlan[planKey] = {
                  newAtId: PKey.next(),
                  representativeQuestion: question,
                  isManual: planKey === MANUAL_PLAN_KEY,
                };
              }
              question.setJobListPKey(atCreationPlan[planKey].newAtId);
            }
          }

          if (Utils.isEmptyString(question.getJobListPKey())) {
            AppLog.warn(
              "BoJobManager.SaveCoreQuestions [Questions SKIP] pKey=" +
                question.getPKey() +
                " no jobListPKey resolved — skipping",
            );
            return;
          }
          answeredQuestions.push(question);
        } else if (question.getDone() == "0" || question.getVisible() == "0") {
            
          question.setObjectStatusFrozen(true);
          question.setValue(question.getLastValue());
          question.setObjectStatusFrozen(false);

          if (!Utils.isEmptyString(question.getRvkpiPKey())) {
            // Done-flag uncheck: the Core analog of legacy SaveAsync's `.delete()` on an un-answered/hidden
            // question (SaveAsync.bl.js:152-162). In Core the persisted answer IS the RetailVisitKpi
            // (keyed by rvkpiPKey), not the question row — so un-checking the done flag (done "1"→"0")
            // or hiding a conditional child (visible "1"→"0") must DELETE that RVKPI (and its child AIV
            // for a Toggle), else it survives as a stale/orphaned answer, which is exactly the
            // "change in the checkmark box not persisting after sync" bug. The rvkpiPKey guard means a
            // LastValue carry-forward copy (Local___xxx, which has NO current-visit RVKPI) is never
            // collected here — mirroring legacy's "reset to NEW, don't delete" carry-forward nuance.
            questionsToUnanswer.push(question);
          }

          // Drop unanswered/hidden manual questions from the in-memory list (mirrors legacy
          // .delete()). Predefined questions are kept — a reopen rebuilds them from the DB.
          if (question.getManual() === "1") {
            manualQuestionsToRemove.push(question.getPKey());
          }
        }
      });

      me.getLoQuestions().resumeListRefresh(true);

      // Remove the collected manual questions, batched (a list cannot be mutated mid-iteration).
      // Their RetailVisitKpi deletes, if any, are handled by the questionsToUnanswer pass below.
      if (manualQuestionsToRemove.length > 0) {
        me.getLoQuestions().suspendListRefresh();
        me.getLoQuestions().removeItems(manualQuestionsToRemove);
        me.getLoQuestions().resumeListRefresh(true);
      }

      // Done-flag uncheck: DELETE the RetailVisitKpi (and any child AIV) for questions that were
      // un-answered or hidden this session. Runs BEFORE the "nothing to save" early-return so an
      // uncheck-only save (zero answered questions, no new ATs) still deletes the stale RVKPI.
      // Children-first (AIV then RVKPI), mirroring CleanupVisitAssessments' delete ordering.
      var unanswerDeletePromises = [];
      // AT cleanup: the RVKPI ids we DELETE this save. cleanupEmptyStandardAts() below
      // uses this set to decide whether each affected AssessmentTask has lost its last answer — the
      // still-uncommitted RVKPI deletes are not yet visible to a DB read, so we subtract this set from
      // the AT's DB sibling rows to know the post-save survivor count.
      var deletedRvkpiIds = [];
      questionsToUnanswer.forEach(function (question) {
        var rvkpiId = question.getRvkpiPKey();
        deletedRvkpiIds.push(rvkpiId);
        // Toggle answers carry a child AssessmentIndValue (aivPKey) — delete it first.
        if (
          question.getDataType() === "Toggle" &&
          !Utils.isEmptyString(question.getAivPKey())
        ) {
          AppLog.info(
            "BoJobManager.SaveCoreQuestions [AIV DELETE — question un-answered/hidden] aivPKey=" +
              question.getAivPKey() +
              " rvkpiId=" +
              rvkpiId,
          );
          unanswerDeletePromises.push(
            Facade.putTrackedObjectInTransaction({
              name: "AssessmentIndValue",
              idAttribute: "Id",
              idProperty: "pKey",
              mapping: { pKey: "Id" },
              changeType: "D",
              data: { pKey: question.getAivPKey() },
            }),
          );
        }
        // A store-check picture's tag record (ATCD) is linked to the RVKPI's AssessmentTask, not
        // to the RVKPI itself, so deleting the RVKPI leaves the ATCD behind as an orphan. Query the
        // ATCD(s) belonging to this RVKPI's picture(s) and delete them in the same transaction,
        // before the parent AssessmentTask is removed.
        var atcdStmt = jobDefDataSource.getCustomStatement("AtcdForRvkpiPicture")({
          rvkpiPKey: rvkpiId,
        });
        unanswerDeletePromises.push(
          Facade.executeQueries([atcdStmt]).then(function (atcdResult) {
            var atcdRows = (atcdResult && atcdResult[0]) || [];
            return when.all(
              atcdRows.map(function (atcdRow) {
                AppLog.info(
                  "BoJobManager.SaveCoreQuestions [ATCD DELETE — RVKPI un-answered/hidden] atcdId=" +
                    atcdRow.Id +
                    " rvkpiId=" +
                    rvkpiId,
                );
                // Record the deleted ATCD id so BoCall.SaveAsync can tell LoCallAttachments to
                // skip it — otherwise the attachment save queues a second DELETE for the same
                // ATCD pKey (the picture attached to this un-answered question is also removed
                // from LoCallAttachments in the same save).
                deletedAtcdIds.push(atcdRow.Id);
                return Facade.putTrackedObjectInTransaction({
                  name: "AssessmentTaskContentDocument",
                  idAttribute: "Id",
                  idProperty: "pKey",
                  mapping: { pKey: "Id" },
                  changeType: "D",
                  data: { pKey: atcdRow.Id },
                });
              }),
            );
          }),
        );
        AppLog.info(
          "BoJobManager.SaveCoreQuestions [RVKPI DELETE — question un-answered/hidden] rvkpiId=" +
            rvkpiId +
            " pKey=" +
            question.getPKey() +
            " done=" +
            question.getDone() +
            " visible=" +
            question.getVisible(),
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
        // Clear the in-memory back-fill so a subsequent same-session save does not re-enter an
        // UPDATE on the now-deleted RVKPI (and re-answering routes back through the INSERT path).
        question.setObjectStatusFrozen(true);
        question.setRvkpiPKey(" ");
        question.setPKey( Utils.isEmptyString(question.getJobDefinitionPKey())
            ? PKey.next()                        // manual/OTHER: no ATI id — fresh non-blank Local_ id
            : question.getJobDefinitionPKey()    // predefined/historical: ATI fallback, matches Block 1
        );
        if (!Utils.isEmptyString(question.getAivPKey())) {
          question.setAivPKey(" ");
        }
        question.setObjectStatusFrozen(false);
      });

      // Fold in RVKPI ids deleted by the survey un-answer phase(s) earlier in this save. Those
      // deletes are queued (not committed), so like the question deletes they must be subtracted
      // from the AT's DB sibling rows to compute the real post-save survivor count. Without this,
      // a standard AT whose only answer was an un-answered survey is never evaluated for deletion.
      var allDeletedRvkpiIds = deletedRvkpiIds.concat(
        Utils.isDefined(surveyDeletedRvkpiIds) ? surveyDeletedRvkpiIds : []
      );

      // AT cleanup: after un-answering questions, an AssessmentTask can be left with no
      // surviving RetailVisitKpi. Delete such an AT ONLY when it is a STANDARD task (IsStandardTask==1)
      // and has no answer left once this save's deletes/inserts settle. Non-standard ATs are kept even
      // when empty (they may be reused later — mirrors CleanupVisitAssessments' non-standard "keep &
      // demagnetize" rule). protectedAtIds guards an AT that a question ANSWERED in the SAME save now
      // points at (its INSERT is queued but not committed, so the DB sibling query cannot see it) — e.g.
      // uncheck one sibling and answer another under the same ATD: the AT must survive.
      function cleanupEmptyStandardAts(deletedIds, protectedAtIds) {
        if (deletedIds.length === 0) {
          return when.resolve();
        }
        var deletedIdSet = {};
        deletedIds.forEach(function (id) {
          deletedIdSet[id] = true;
        });
        // CROSS-PHASE protection: saveCoreSurveys runs BEFORE this questions phase in the
        // SAME save (BoJobManager.SaveAsync.bl.js sequences surveys → questions), INSERTing each answered
        // survey's RetailVisitKpi into the shared __txData buffer. Those inserts are not yet committed, so
        // the AtWithSiblingsForRvkpi DB query below cannot see them — and the caller's protectedAtIds only
        // covers ATs an answered QUESTION points at. A Store Check question and a Product Survey can share
        // one AssessmentTaskDefinition, hence one AssessmentTask; un-checking the ONLY question on that
        // shared standard AT would otherwise compute survivorCount=0 and DELETE the AT, orphaning the survey
        // RVKPI just inserted. Oracle: keep the AT if ANY other RVKPI (incl. a same-save survey) still
        // occupies it. Fold every answered (done=="1") survey's resolved AT id — read from the same
        // LoPOS→getSurveys collection saveAsync feeds to saveCoreSurveys — into the protected set. An
        // already-persisted survey's AT is caught by the DB query too, so this is at worst a harmless
        // belt-and-suspenders; the case it uniquely fixes is the same-save (still-uncommitted) survey.
        var effectiveProtectedAtIds = {};
        if (protectedAtIds) {
          Object.keys(protectedAtIds).forEach(function (atId) {
            effectiveProtectedAtIds[atId] = true;
          });
        }
        if (Utils.isDefined(me.getLoPOS())) {
          me.getLoPOS()
            .getAllItems()
            .forEach(function (liPos) {
              var loSurveys = liPos.getSurveys();
              if (!Utils.isDefined(loSurveys)) {
                return;
              }
              loSurveys.getAllItems().forEach(function (survey) {
                if (
                  survey.getDone() == "1" &&
                  !Utils.isEmptyString(survey.getJobListPKey())
                ) {
                  effectiveProtectedAtIds[survey.getJobListPKey()] = true;
                }
              });
            });
        }
        // One lookup per deleted RVKPI (anchored on the RVKPI, a DB fact — robust regardless of how a
        // reloaded-then-unchecked question repopulated its in-memory jobListPKey). Rows carry the parent
        // AtId, its IsStandardTask flag, and each surviving sibling RVKPI id on that AT.
        var lookups = deletedIds.map(function (rvkpiId) {
          var stmt = jobDefDataSource.getCustomStatement(
            "AtWithSiblingsForRvkpi",
          )({ rvkpiPKey: rvkpiId });
          return Facade.executeQueries([stmt]).then(function (result) {
            return result[0] || [];
          });
        });
        return when.all(lookups).then(function (perRvkpiRows) {
          // Fold every affected AT into { atId -> { isStandard, survivors:Set } }. survivors excludes
          // the RVKPIs we are deleting this save.
          var atInfo = {};
          perRvkpiRows.forEach(function (rows) {
            rows.forEach(function (row) {
              if (!row.AtId) {
                return;
              }
              if (!atInfo.hasOwnProperty(row.AtId)) {
                atInfo[row.AtId] = {
                  isStandard: row.IsStandardTask == "1",
                  survivors: {},
                };
              }
              if (
                !Utils.isEmptyString(row.RvkpiId) &&
                !deletedIdSet[row.RvkpiId]
              ) {
                atInfo[row.AtId].survivors[row.RvkpiId] = true;
              }
            });
          });
          var atDeletePromises = [];
          Object.keys(atInfo).forEach(function (atId) {
            var info = atInfo[atId];
            var survivorCount = Object.keys(info.survivors).length;
            var isProtected = effectiveProtectedAtIds[atId];
            if (info.isStandard && survivorCount === 0 && !isProtected) {
              AppLog.info(
                "BoJobManager.SaveCoreQuestions [AT DELETE] atId=" +
                  atId +
                  " — standard task left with no surviving RVKPI after un-answer",
              );
              atDeletePromises.push(
                Facade.putTrackedObjectInTransaction({
                  name: "AssessmentTask",
                  idAttribute: "Id",
                  idProperty: "pKey",
                  mapping: { pKey: "Id" },
                  changeType: "D",
                  data: { pKey: atId },
                }),
              );
              // same-session re-answer: getQuestions is gated by
              // getQuestionsInitialized()!=="1", so on a back()+reopen WITHIN the same visit the
              // loQuestions items are the SAME in-memory objects — they are NOT rebuilt from the DB.
              // The un-answer scrub above cleared each item's rvkpiPKey/aivPKey but LEFT its
              // jobListPKey pointing at this AssessmentTask, which we are now deleting. Without also
              // clearing that pointer, a same-session re-answer sees a non-empty jobListPKey (line
              // ~172), skips AT creation, and INSERTs its new RetailVisitKpi onto this now-deleted AT
              // — orphaning the answer so it reads back as "not saved". Scrub jobListPKey -> ' ' (frozen
              // to avoid marking the item dirty) on every question still pointing at the deleted AT so
              // the re-answer re-enters the create/reuse path and mints a fresh current-visit AT.
              // Inert on the exit+reopen path (the BO is disposed and loQuestions rebuilt from DB).
              me.getLoQuestions()
                .getAllItems()
                .forEach(function (q) {
                  if (q.getJobListPKey() === atId) {
                    q.setObjectStatusFrozen(true);
                    q.setJobListPKey(" ");
                    q.setObjectStatusFrozen(false);
                  }
                });
              // Same reason, second in-memory source: once the question item's jobListPKey is cleared
              // above, a same-session re-answer falls into the AT-reuse path (~line 199) which reads the
              // AT id back from the matching LoJobDefinitions row. That row was stamped with this AT when
              // it was first created and still points at it after the delete — so the reuse would hand the
              // re-answer the SAME deleted AT. Clear the LoJobDefinitions pointer too so the reuse lookup
              // misses and the create path mints a fresh current-visit AT.
              if (Utils.isDefined(me.getLoJobDefinitions())) {
                me.getLoJobDefinitions()
                  .getItemsByParam({ jobListPKey: atId })
                  .forEach(function (jd) {
                    jd.setObjectStatusFrozen(true);
                    jd.setJobListPKey(" ");
                    jd.setObjectStatusFrozen(false);
                  });
              }
              // Third in-memory source: a survey can share this standard AT (see cross-phase note above).
              // If a survey still points at the AT we just deleted, a same-session re-answer would skip AT
              // creation and INSERT its new RVKPI onto the deleted AT — orphaning the answer. Scrub survey
              // jobListPKey -> ' ' (frozen) so the re-answer re-enters the create/reuse path.
              if (Utils.isDefined(me.getLoPOS())) {
                me.getLoPOS().getAllItems().forEach(function (liPos) {
                  var loSurveysForScrub = liPos.getSurveys();
                  if (!Utils.isDefined(loSurveysForScrub)) { return; }
                  loSurveysForScrub.getAllItems().forEach(function (svy) {
                    if (svy.getJobListPKey() === atId) {
                      svy.setObjectStatusFrozen(true);
                      svy.setJobListPKey(" ");
                      svy.setObjectStatusFrozen(false);
                    }
                  });
                });
              }
            } else {
              AppLog.info(
                "BoJobManager.SaveCoreQuestions [AT KEEP] atId=" +
                  atId +
                  " isStandard=" +
                  info.isStandard +
                  " survivors=" +
                  survivorCount +
                  " protected=" +
                  (isProtected ? "1" : "0"),
              );
            }
          });
          return when.all(atDeletePromises);
        });
      }

      if (
        answeredQuestions.length === 0 &&
        Object.keys(atCreationPlan).length === 0
      ) {
        // No answers/ATs to save this phase — but still flush any un-answer deletes collected above,
        // then clean up any standard AT left empty by them. No answered questions here, so no AT is
        // protected by a same-save insert.
        return when.all(unanswerDeletePromises).then(function () {
          return cleanupEmptyStandardAts(allDeletedRvkpiIds, {});
        });
      }

      // Fetch TaskType for predefined ATDs and look up an existing OTHER AT for manuals.
      // Both happen in parallel. The OTHER AT lookup ONLY records plan.existingAtId on
      // its plan; the back-fill of question.jobListPKey happens in a separate pass after
      // when.all resolves so the data flow is: fetch → resolve → back-fill → INSERT.
      var planKeys = Object.keys(atCreationPlan);
      var taskTypeFetchPromises = planKeys.map(function (planKey) {
        var plan = atCreationPlan[planKey];
        if (plan.isManual) {
          plan.taskType = BLConstants.ASSESSMENT_TASK.TASK_TYPE_OTHER;
          var otherAtStmt = jobDefDataSource.getCustomStatement(
            "ExistingOtherAssessmentTaskForVisit",
          )({
            clbMainPKey: me.getClbMainPKey(),
          });
          return Facade.executeQueries([otherAtStmt]).then(function (result) {
            if (result[0] && result[0][0] && result[0][0].Id) {
              plan.existingAtId = result[0][0].Id;
              AppLog.info(
                "BoJobManager.SaveCoreQuestions [Manual Reuse-AT DB] existingAtId=" +
                  plan.existingAtId,
              );
            }
          });
        }
        var stmt = jobDefDataSource.getCustomStatement(
          "AssessmentTaskDefinitionTaskType",
        )({ atdPKey: planKey });
        // Predefined-ATD DB reuse — mirrors saveCoreSurveys' ExistingAssessmentTaskForVisit lookup.
        // The in-memory AT-creation registry (atCreationPlan / LoJobDefinitions.jobListPKey) only lives
        // for the current save, so a question answered in a PRIOR session (whose sibling under the same
        // ATD already created the AT, then exit+reopen disposed the registry) reloads with an empty
        // jobListPKey and no way to find that AT. Without a DB fallback this phase mints a DUPLICATE
        // AssessmentTask for the ATD. Query the DB for an existing AT on this ATD+visit and, if found,
        // record it as plan.existingAtId; the back-fill (Step 4b), INSERT-skip and freshAtIds machinery
        // below then redirect this plan's questions onto the real AT instead of the phantom newAtId.
        var existingAtStmt = jobDefDataSource.getCustomStatement(
          "ExistingAssessmentTaskForVisit",
        )({ atdPKey: planKey, clbMainPKey: me.getClbMainPKey() });
        return Facade.executeQueries([stmt, existingAtStmt]).then(function (result) {
          var taskType =
            result[0] && result[0][0]
              ? result[0][0].TaskType
              : "ConductInStoreSurveys";
          AppLog.info(
            "BoJobManager.SaveCoreQuestions [ATD lookup] atdPKey=" +
              planKey +
              " taskType=" +
              taskType,
          );
          plan.taskType = taskType;
          if (result[1] && result[1][0] && result[1][0].Id) {
            plan.existingAtId = result[1][0].Id;
            AppLog.info(
              "BoJobManager.SaveCoreQuestions [Reuse-AT DB] atdPKey=" +
                planKey +
                " existingAtId=" +
                plan.existingAtId,
            );
          }
        });
      });

      // Await the un-answer deletes (already enqueued into the shared buffer) alongside the
      // TaskType fetches so the phase does not resolve before they are settled.
      return when.all(taskTypeFetchPromises.concat(unanswerDeletePromises)).then(function () {
        // Back-fill phase: for plans with a DB-resolved existingAtId, redirect any
        // questions that had been provisionally pointed at the local newAtId to the
        // real AT id. Done here (after all fetches resolve) instead of inside the
        // promise callback so the mutation is visible to a single linear reader.
        planKeys.forEach(function (planKey) {
          var plan = atCreationPlan[planKey];
          if (!plan.existingAtId) {
            return;
          }
          answeredQuestions.forEach(function (q) {
            if (q.getJobListPKey() === plan.newAtId) {
              q.setObjectStatusFrozen(true);
              q.setJobListPKey(plan.existingAtId);
              q.setObjectStatusFrozen(false);
            }
          });
        });

        // No nested transaction: all AT/RVKPI/AIV writes below queue into the single shared
        // Facade.__txData buffer, which the framework's outer save envelope flushes. A nested
        // startTransaction/commit here would clear that shared buffer and could drain a sibling
        // phase's still-uncommitted writes.

        // INSERT AssessmentTasks
        var atSavePromises = planKeys.map(function (planKey) {
          var plan = atCreationPlan[planKey];
          if (plan.existingAtId) {
            // OTHER AT already exists in DB; questions have been back-filled to point at it.
            return when.resolve();
          }
          var q = plan.representativeQuestion;
          var atStatus =
            visitStatusToAtStatusMap[me.getClbStatus()] ||
            BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED;
          var atName = plan.isManual
            ? Localization.resolve("ClbManualQuestionGroupName")
            : q.getJobDefinitionListText();
          AppLog.info(
            "BoJobManager.SaveCoreQuestions [AT INSERT] planKey=" +
              planKey +
              " atId=" +
              plan.newAtId +
              " taskType=" +
              plan.taskType +
              " status=" +
              atStatus,
          );
          var originalStatus = q.getObjectStatus();
          q.setObjectStatus(STATE.NEW);
          return helper
            .saveTrackedObjectWithMapping(
              q,
              {
                tableName: "AssessmentTask",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: {},
              },
              [
                { name: "pKey", dsColumn: "Id", value: plan.newAtId },
                // For manual plans planKey is the sentinel; AssessmentTaskDefinitionId must be NULL.
                {
                  name: "jobDefListPKey",
                  dsColumn: "AssessmentTaskDefinitionId",
                  value: plan.isManual ? null : planKey,
                },
                {
                  name: "clbMainPKey",
                  dsColumn: "ParentId",
                  value: me.getClbMainPKey(),
                },
                {
                  name: "jobDefinitionListText",
                  dsColumn: "Name",
                  value: atName,
                },
                { name: "description", dsColumn: "Description", value: atName },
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
                  value: ApplicationContext.get("user").getInternalOrgUnitId(),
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
                {
                  name: "endTime",
                  dsColumn: "EndTime",
                  value: Utils.getMaxDate(),
                },
              ],
            )
            .then(function (result) {
              q.setObjectStatus(originalStatus);
              return result;
            });
        });

        return when.all(atSavePromises).then(function () {
          // Step 4b: Sync in-memory jobListPKeys.
          // Prefer the DB-resolved existingAtId over plan.newAtId: when the reuse lookup hit,
          // newAtId is a phantom local id whose INSERT was skipped, so seeding an unanswered
          // item with it would orphan the RVKPI once that item is answered in a later save.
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
          questions.forEach(function (question) {
            if (Utils.isEmptyString(question.getJobListPKey())) {
              var plan = atCreationPlan[question.getJobDefListPKey()];
              if (plan) {
                question.setJobListPKey(plan.existingAtId || plan.newAtId);
              }
            }
          });

          // Step 4c: UPDATE status on ATs that already existed (i.e. were not just INSERTED above).
          // Build the set of AT ids that came from a fresh INSERT in this transaction; exclude
          // them from the status UPDATE since the INSERT already wrote the correct status.
          var existingAtStatus =
            visitStatusToAtStatusMap[me.getClbStatus()] ||
            BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS;
          var freshAtIds = {};
          Object.keys(atCreationPlan).forEach(function (planKey) {
            var plan = atCreationPlan[planKey];
            if (!plan.existingAtId) {
              freshAtIds[plan.newAtId] = true;
            }
          });
          // freshAtIds is keyed by AT pKey (NOT plan key), so the filter below correctly
          // skips ATs whose INSERT we just emitted, while still including ATs that were
          // already in the DB (whether resolved via Reuse-AT or pre-existing for predefined ATDs).
          var existingAtIds = {};
          answeredQuestions.forEach(function (question) {
            var atId = question.getJobListPKey();
            if (!Utils.isEmptyString(atId) && !freshAtIds[atId]) {
              existingAtIds[atId] = true;
            }
          });
          var existingAtUpdatePromises = Object.keys(existingAtIds).map(
            function (atId) {
              AppLog.info(
                "BoJobManager.SaveCoreQuestions [AT UPDATE] atId=" +
                  atId +
                  " status=" +
                  existingAtStatus,
              );
              return Facade.putTrackedObjectInTransaction({
                name: "AssessmentTask",
                idAttribute: "Id",
                idProperty: "pKey",
                mapping: { pKey: "Id", status: "Status" },
                changeType: "U",
                data: { pKey: atId, status: existingAtStatus },
              });
            },
          );

          return when.all(existingAtUpdatePromises).then(function () {
            // Step 4d: Stamp the resolved AT Id onto LiPOS survey items.
            // Prefer the DB-resolved existingAtId over the phantom newAtId (see Step 4b) so a
            // cross-stamped survey answered in a later save reuses the real AT instead of an
            // unpersisted local id.
            if (Utils.isDefined(me.getLoPOS())) {
              me.getLoPOS()
                .getAllItems()
                .forEach(function (liPOS) {
                  var loSurveysInPOS = liPOS.getSurveys();
                  if (!Utils.isDefined(loSurveysInPOS)) {
                    return;
                  }
                  loSurveysInPOS.getAllItems().forEach(function (survey) {
                    if (Utils.isEmptyString(survey.getJobListPKey())) {
                      var plan = atCreationPlan[survey.getJobDefListPKey()];
                      if (plan) {
                        survey.setObjectStatusFrozen(true);
                        survey.setJobListPKey(
                          plan.existingAtId || plan.newAtId,
                        );
                        survey.setObjectStatusFrozen(false);
                      }
                    }
                  });
                });
            }

            // Step 5: Save RVKPIs
            // Picture parent: when a freshly-answered slot's pKey is still the ATI
            // fallback (COALESCE(RetailVisitKpi.Id, AssessmentTaskIndDefinition.Id) === the ATI id),
            // we mint a Local_ RVKPI id below whose value diverges from the slot's in-memory pKey.
            // A picture attached to that slot this session carries the stale ATI pKey as its
            // clbMainPKey (= SF_FileLink.ParentId), which is not a persisted record, so on reopen the
            // attachment read (which joins RetailVisitKpi.Id = SF_FileLink.ParentId) can never find it.
            // Converge the slot's in-memory pKey to the minted RVKPI id — the same identity a reopen
            // produces via COALESCE — and record old→new in pictureParentRemapping so the caller
            // (BoCall.SaveAsync) re-points any already-attached picture, mirroring how the historical
            // carry-forward re-key above feeds historicalQuestionKeyMapping. Collected here and applied
            // after the RVKPI saves resolve, inside a suspend/resume bracket, to avoid churning the
            // list mid-iteration.
            var pKeyConvergences = [];
            // Per-record INSERT/UPDATE/SKIP outcomes are logged individually and also tallied
            // into rvkpiStats so a per-phase summary line is emitted (below) alongside the
            // per-record lines.
            var rvkpiStats = { inserted: 0, updated: 0, skipped: 0 };
            var rvkpiSavePromises = answeredQuestions.map(function (question) {
              if (question.getObjectStatus() === STATE.PERSISTED) {
                rvkpiStats.skipped++;
                AppLog.info(
                  "BoJobManager.SaveCoreQuestions [RVKPI SKIP] pKey=" +
                    question.getPKey() +
                    " already PERSISTED",
                );
                return when.resolve({ question: question, skipped: true });
              }

              // Decide INSERT vs UPDATE from a DB fact, not from in-memory state. rvkpiPKey is a
              // derived datasource attribute carrying the current-visit RetailVisitKpi.Id (empty when
              // no RVKPI exists yet for this slot). This is datatype-agnostic and immune to the
              // in-memory NEW bit being dropped when the question is reloaded on reopen (objectStatus
              // 6→5), which otherwise misroutes a freshly-answered non-Toggle question to UPDATE and
              // orphans the RVKPI (blank AssessmentTaskId/VisitId/AssessmentIndDefinitionId).
              var isNewRvkpi = Utils.isEmptyString(question.getRvkpiPKey());

              // A NEW RetailVisitKpi must carry a Local_ id so SmartSync enqueues the insert. Most
              // slots already resolve to a Local_ pKey (Block 2 carry-forward, or a same-session
              // freshly-minted AT), which we keep as-is. But an UNANSWERED slot on a synced AT
              // COALESCEs (DsLoQuestions_sfc Block 1: pKey = COALESCE(RetailVisitKpi.Id,
              // AssessmentTaskIndDefinition.Id)) to the server-style AssessmentTaskIndDefinition.Id —
              // i.e. pKey === jobDefinitionPKey (that same ATI id). A NEW record with a non-Local_ id
              // trips the SmartSync !_isLocalRecord skip guard and the insert is silently dropped from
              // disk AND the queue, so the answer is lost on navigate-back. Only in THAT
              // case do we mint a fresh Local_ id; the RVKPI re-binds on reopen by its FKs (aidId/atId/
              // visitId), not by Id, so the new id does not orphan or duplicate it.
              var newRvkpiPKey =
                question.getPKey() === question.getJobDefinitionPKey()
                  ? PKey.next()
                  : question.getPKey();

              if (isNewRvkpi) {
                question.setObjectStatus(STATE.NEW);
                // Back-fill rvkpiPKey so a second save in the same session routes to UPDATE (not a
                // duplicate INSERT) — GetQuestions does not re-run on reopen within the same visit.
                question.setRvkpiPKey(newRvkpiPKey);
                // Picture parent: when we minted a fresh RVKPI id for an ATI-fallback
                // slot, the slot's in-memory pKey (still the ATI id) diverges from the RVKPI id.
                // Record old-slot-pKey → RVKPI-id in pictureParentRemapping (kept separate from the
                // historical-question mapping — these are NOT historical questions) so BoCall.SaveAsync
                // re-points any picture attached to the stale slot pKey, and queue the slot's pKey to
                // converge to the RVKPI id below.
                if (newRvkpiPKey !== question.getPKey()) {
                  pictureParentRemapping.add(
                    question.getPKey(),
                    newRvkpiPKey,
                  );
                  pKeyConvergences.push({
                    question: question,
                    newPKey: newRvkpiPKey,
                  });
                }
                rvkpiStats.inserted++;
                AppLog.info(
                  "BoJobManager.SaveCoreQuestions [RVKPI INSERT] newPKey=" +
                    newRvkpiPKey +
                    " dataType=" +
                    question.getDataType() +
                    " atId=" +
                    question.getJobListPKey(),
                );
              } else {
                rvkpiStats.updated++;
                AppLog.info(
                  "BoJobManager.SaveCoreQuestions [RVKPI UPDATE] pKey=" +
                    question.getPKey() +
                    " dataType=" +
                    question.getDataType() +
                    " atId=" +
                    question.getJobListPKey(),
                );
              }

              var dataType = question.getDataType();
              var boolVal = null,
                intVal = null,
                decVal = null,
                strVal = null;
              if (dataType === "NullableBoolean") {
                // See saveCoreSurveys for the case-insensitive rationale. The empty/unanswered case is
                // persisted as SQL null (not "false") so the tri-state model round-trips: a cleared
                // NullableBoolean carries " " in-memory and maps back to a null ActualBooleanValue,
                // which the load COALESCE default (' ') re-surfaces as the blank third state, keeping
                // "cleared / never answered" distinct from an explicit "False".
                boolVal = Utils.isEmptyString(question.getValue())
                  ? null
                  : BLUtils.normalizeNullableBoolean(question.getValue());
              } else if (dataType === "Toggle") {
                // Picklist answers are stored exclusively via AssessmentIndValue child records
              } else if (dataType === "Decimal") {
                decVal = question.getValue();
              } else if (dataType === "Number") {
                intVal = question.getValue();
              } else if (dataType !== "Date") {
                strVal = question.getValue();
              }
              var responseType =
                question.getManual() === "1" ? "Manual" : "Preset";

              var rvkpiSave;
              if (!isNewRvkpi && dataType === "Toggle") {
                rvkpiSave = when.resolve(null);
              } else if (isNewRvkpi) {
                var rvkpiDataObj = {
                  pKey: newRvkpiPKey,
                  atId: question.getJobListPKey(),
                  aidId: question.getJobDefinitionMetaPKey(),
                  visitId: question.getClbMainPKey(),
                  productId: question.getPrdMainPKey(),
                  posId: question.getPosId(),
                  boolVal: boolVal,
                  intVal: intVal,
                  decVal: decVal,
                  strVal: strVal,
                  dateTimeVal: dataType === "Date" ? question.getValue() : null,
                  responseType: responseType,
                };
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
                  },
                  changeType: "N",
                  data: rvkpiDataObj,
                });
              } else {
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
                    // Target the RVKPI's own id (rvkpiPKey). For a slot answered earlier this
                    // session it may be a freshly-minted Local_ id that diverges from the slot's
                    // pKey (the ATI id); on reopen Block 1 makes pKey === rvkpiPKey === RVKPI.Id,
                    // so this is a no-op there.
                    pKey: question.getRvkpiPKey(),
                    boolVal: boolVal,
                    intVal: intVal,
                    decVal: decVal,
                    strVal: strVal,
                    dateTimeVal:
                      dataType === "Date" ? question.getValue() : null,
                    responseType: responseType,
                  },
                });
              }

              return rvkpiSave.then(function () {
                return {
                  question: question,
                  // The RVKPI's own id (rvkpiPKey), so a Toggle's child AssessmentIndValue parents to
                  // the record actually written — the freshly-minted Local_ id when we minted one.
                  rvkpiId: question.getRvkpiPKey(),
                  skipped: false,
                };
              });
            });

            return when.all(rvkpiSavePromises).then(function (rvkpiResults) {
              AppLog.info(
                "BoJobManager.SaveCoreQuestions [RVKPI] visitId=" +
                  me.getClbMainPKey() +
                  " inserted=" +
                  rvkpiStats.inserted +
                  " updated=" +
                  rvkpiStats.updated +
                  " skipped=" +
                  rvkpiStats.skipped,
              );

              // Picture parent: converge each ATI-fallback slot's in-memory pKey to its
              // minted RVKPI id, now that the RVKPI insert has been queued. This matches the identity a
              // reopen produces (COALESCE(RetailVisitKpi.Id, ATI.Id) === RVKPI.Id) so the in-session
              // gallery-icon correlation (clbMainPKey === question.getPKey()) and any subsequently
              // attached picture land on the RVKPI id. Batched under one suspend/resume bracket, as the
              // historical carry-forward re-key above does, to avoid churning the list mid-iteration.
              if (pKeyConvergences.length > 0) {
                me.getLoQuestions().suspendListRefresh();
                pKeyConvergences.forEach(function (convergence) {
                  convergence.question.setPKey(convergence.newPKey);
                });
                me.getLoQuestions().resumeListRefresh(true);
              }

              // Step 6: Save AIV for Toggle questions
              var aivStats = { inserted: 0, updated: 0 };
              var aivSavePromises = [];
              rvkpiResults.forEach(function (result) {
                if (result.skipped) {
                  return;
                }
                var question = result.question;
                if (question.getDataType() !== "Toggle") {
                  question.setObjectStatus(STATE.PERSISTED);
                  return;
                }

                var rvkpiId = result.rvkpiId;
                // Predefined questions arrive with toggleId="DomXxx" (raw AID.Name); manual questions
                // (added via AddQuestion) arrive with toggleId="Xxx" (Dom-prefix stripped by
                // DsLoJobDefinitionMetas). The picklist cache is keyed by raw AID.Name, so for
                // manual questions only we re-add the prefix. Predefined questions are passed
                // through verbatim so legitimately-named non-"Dom" picklists are not corrupted.
                var rawToggleId = question.getToggleId();
                var toggleId;
                if (
                  question.getManual() === "1" &&
                  !Utils.startsWith(rawToggleId, "Dom")
                ) {
                  toggleId = "Dom" + rawToggleId;
                } else {
                  toggleId = rawToggleId;
                }
                var selectedCode = question.getValue();
                var existingAivPKey = question.getAivPKey();
                var matchedAidvPKey = me.lookupAidvPKeyInCache(
                  loPicklistCache,
                  toggleId,
                  selectedCode,
                );

                if (!matchedAidvPKey) {
                  if (!Utils.isEmptyString(selectedCode)) {
                    AppLog.info(
                      "BoJobManager.SaveCoreQuestions [Questions][AIV][SKIP] visitId=" +
                        me.getClbMainPKey() +
                        " toggleId=" +
                        toggleId +
                        " code=" +
                        selectedCode +
                        " — AIDV not in cache, AIV not saved for RVKPI " +
                        rvkpiId,
                    );
                  }
                  question.setObjectStatus(STATE.PERSISTED);
                  return;
                }

                var aivAction = Utils.isEmptyString(existingAivPKey)
                  ? "INSERT"
                  : "UPDATE";
                var aivPromise;
                var newAivId = null;
                if (aivAction === "INSERT") {
                  newAivId = PKey.next();
                  aivStats.inserted++;
                  AppLog.info(
                    "BoJobManager.SaveCoreQuestions [AIV INSERT] aivId=" +
                      newAivId +
                      " rvkpiId=" +
                      rvkpiId +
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
                      aivSourceId: rvkpiId,
                      aivAidvId: matchedAidvPKey,
                    },
                  });
                } else {
                  aivStats.updated++;
                  AppLog.info(
                    "BoJobManager.SaveCoreQuestions [AIV UPDATE] aivPKey=" +
                      existingAivPKey +
                      " rvkpiId=" +
                      rvkpiId +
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

                aivSavePromises.push(
                  aivPromise.then(function () {
                    // Stamp newAivId onto the in-memory question. Without this back-fill
                    // the next save in the same session would re-enter the INSERT branch
                    // and create a duplicate AIV row for the same RVKPI.
                    if (!Utils.isEmptyString(newAivId)) {
                      question.setAivPKey(newAivId);
                    }
                    question.setObjectStatus(STATE.PERSISTED);
                  }),
                );
              });

              return when.all(aivSavePromises).then(function () {
                if (aivStats.inserted > 0 || aivStats.updated > 0) {
                  AppLog.info(
                    "BoJobManager.SaveCoreQuestions [AIV] visitId=" +
                      me.getClbMainPKey() +
                      " inserted=" +
                      aivStats.inserted +
                      " updated=" +
                      aivStats.updated,
                  );
                }

                // AT cleanup: now that answered questions have their FINAL resolved AT ids
                // (Step 4b back-fill + Reuse-AT), delete any standard AT left empty by this save's
                // un-answers. protectedAtIds = every AT an answered question now points at, so an AT
                // that lost one sibling but gained/kept another answer in the SAME save is never deleted
                // (e.g. uncheck one question, answer another under the same ATD — the AT survives).
                var protectedAtIds = {};
                answeredQuestions.forEach(function (question) {
                  var atId = question.getJobListPKey();
                  if (!Utils.isEmptyString(atId)) {
                    protectedAtIds[atId] = true;
                  }
                });
                return cleanupEmptyStandardAts(allDeletedRvkpiIds, protectedAtIds);
              });
            }); // end RVKPI results
          }); // end existingAtUpdatePromises
        }); // end AT saves
      }); // end TaskType fetches
    }); // end when.all([boSfHelperPromise, picklistCachePromise])

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  return promise;
}
