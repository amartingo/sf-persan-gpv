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
 * @function getSurveys
 * @this BoJobManager
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @description This function retrieves and processes surveys related to a given product and POS. 
 * It ensures surveys are correctly initialized, applies necessary filtering, and updates survey visibility.
 * @async
 * @namespace CORE
 * @param {String} posIdParam
 * @param {String} prdMainPKeyParam
 * @param {String} jobProductPKeyParam
 * @returns promise
 */
function getSurveys(posIdParam, prdMainPKeyParam, jobProductPKeyParam){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var promise = when.resolve();
var deferreds = [];
var loCurrentPOS = me.getLoPOS().getItemsByParam({"posId": posIdParam});

var faultyJobDefs = me.getLoJobDefinitions().getItemsByParam({
                "dataType": "Toggle",
                "toggleId": " ",
              });
for (var idxFaultyJobDefs = 0; idxFaultyJobDefs < faultyJobDefs.length; idxFaultyJobDefs++) {
  AppLog.error("A question/survey was defined as Toggle, but the Name of the used Data Type doesn't start with 'Dom'. This will lead to an exception when this question has to be shown in UI. Id of corresponding Job Definition Template: '" + faultyJobDefs[idxFaultyJobDefs].jobDefinitionMetaPKey + "'");
}

if (loCurrentPOS.length > 0) {
  var liCurrentPOS = loCurrentPOS[0];
  var loSurveys = liCurrentPOS.getSurveys();

  if (Utils.isDefined(loSurveys)) {
    if (Utils.isDefined(prdMainPKeyParam) && !Utils.isEmptyString(prdMainPKeyParam)) {
      var loFilteredProducts;
      var loProducts = liCurrentPOS.getSurveyProducts();
      var loCurrentProduct = loProducts.getItemsByParam({"pKey": jobProductPKeyParam});

      if (loCurrentProduct.length > 0) {
        var liSurveyProduct = loCurrentProduct[0];
        var surveysNotInitialized = (liSurveyProduct.getSurveysInitialized() !== "1" || liSurveyProduct.getIsSurveyInitializedByManualPrdAdd() !== "1");

        if (surveysNotInitialized &&
          (me.getClbStatus() === BLConstants.VISIT.STATUS_PLANNED ||
            me.getClbStatus() === BLConstants.VISIT.STATUS_INPROGRESS)
        ) {
          var JDLPKeys = liSurveyProduct.getJDLPKeys().split(",").sort();

          // Build dictionary of previously answered questions...
          var sPosBpaMainPKey = liCurrentPOS.getPosId() === " " ? " " : liCurrentPOS.getBpaMainPKey();
          var existingJobMainSurveys = loSurveys.getItemsByParam({"posId": liCurrentPOS.getPosId(), "prdMainPKey": liSurveyProduct.getPrdMainPKey()});
          var existingJobListJobs = me.getLoExistingJobListJobs().getItemsByParamArray([
            {"posBpaMainPKey": sPosBpaMainPKey}, 
            {"prdMainPKey": liSurveyProduct.getPrdMainPKey()}, 
            {"jobListPKey": " ", "op": "NE"}]);
          var bConsiderTargetValues = me.getConsiderTargetValues();
          var currentJob;
          var dicKey;
          var idxJobMains;
          var dicExistingJobs = {};
          var jobDefAndListPKey;
          var sProductPrefix = Localization.resolve('surveyDetailProductPrefix');
          var sStandardACtivities = Localization.resolve('surveyStandardACtivities');
          var currentPOSColumnSurveys = Utils.createDictionary();
          me.getLoSurveyColumns().getAllItems().forEach(function(item){
            // In Core, the POS/Store outlet distinction no longer exists in the data model —
            // LoSurveyColumns is always loaded with measureType "StoreInStore". Legacy mode
            // derives the type from posIdParam (' ' = store-level, otherwise POS-level).
            var currentMeasureType;
            if (Utils.isCoreMode()) {
              currentMeasureType = "StoreInStore";
            } else {
              currentMeasureType = ((posIdParam === " ") ? "Store" : "POS");
            }
            if (item.getMeasureType() == currentMeasureType) {
              currentPOSColumnSurveys.add(item.getJobDefinitionMetaPKey(), item);
            }
          });

          // ... in this call
          for (idxJobMains = 0; idxJobMains < existingJobMainSurveys.length; idxJobMains++) {
            currentJob = existingJobMainSurveys[idxJobMains];
            var isManualProduct = liSurveyProduct.getIsProductAddedManually() == "1";
            var isJobAnswered = currentJob.getDone() == "1";

            if (currentJob.getPosId() === liCurrentPOS.getPosId()) {
              jobDefAndListPKey = currentJob.getJobDefinitionPKey() + currentJob.getJobListPKey();
              if (jobDefAndListPKey === "  ") {
                dicKey = currentJob.getJobDefinitionMetaPKey();
                dicExistingJobs[dicKey] = currentJob;
                deferreds.push(currentJob.setHide("0"));
                if(!isManualProduct || (isManualProduct && !isJobAnswered)) {
                  deferreds.push(currentJob.setObjectStatus(STATE.PERSISTED, true));
                }
              }
              else {
                dicKey = jobDefAndListPKey;
                dicExistingJobs[dicKey] = currentJob;
                if (Utils.isCoreMode()) {
                  // In Core, DsLoJobDefinitions Branches 1+2 always return ' ' as jobListPKey.
                  // Register a secondary key with ' ' jobListPKey so the job-definition loop below
                  // can match this existing answered item and show it instead of creating a blank new one.
                  dicExistingJobs[currentJob.getJobDefinitionPKey() + ' '] = currentJob;
                }
                deferreds.push(currentJob.setGroupSort(currentJob.getJobListPKey() + currentJob.getJobDefListPKey()));
                deferreds.push(currentJob.setHide("1"));
                //If call job from current call is not a matrix survey and has an inactive Activity or JobDefTemplate then make the call job visible.
                var isJobfromCurrentCall = !Utils.startsWith(currentJob.getPKey(), 'Local___xxx');
                var isMatrixSurvey = currentPOSColumnSurveys.containsKey(currentJob.getJobDefinitionMetaPKey()) ;
                var isJDLActive = JDLPKeys.includes(currentJob.getJobDefListPKey());
                var isJDTActive = currentJob.getIsJDTActive() == "1";
                var isQuestionExcluded = currentJob.getIsQuestionExcluded() == "1";
                if (isJobfromCurrentCall && !isMatrixSurvey && (!isJDLActive || !isJDTActive || isQuestionExcluded)) {
                  deferreds.push(currentJob.setHide("0"));
                }
                if(!isManualProduct || (isManualProduct && !isJobAnswered)) {
                  deferreds.push(currentJob.setObjectStatus(STATE.PERSISTED, true));
                }
              }
            }
          }

          // ... in previous calls
          for (idxJobMains = 0; idxJobMains < existingJobListJobs.length; idxJobMains++) {
            currentJob = existingJobListJobs[idxJobMains];
            jobDefAndListPKey = currentJob.getJobDefinitionPKey() + currentJob.getJobListPKey();
            dicKey = jobDefAndListPKey;
            dicExistingJobs[dicKey] = " ";
          }

          var idxJDL;
          var sLastJDLPKey;
          var sCurrentJDLPKey;
          var surveylist = [];
          var listed = (liSurveyProduct.getListedPlanned().indexOf("L")) === -1 ? "0" : "1";
          var planned = (liSurveyProduct.getListedPlanned().indexOf("P")) === -1 ? "0" : "1";
          var prdMainPKey = liSurveyProduct.getPrdMainPKey();
          var posId = liCurrentPOS.getPosId();
          var bpaMainPKey = me.getBpaMainPKey();
          var clbMainPKey = me.getClbMainPKey();
          var referenceDate = me.getReferenceDate();
          var timeFrom = me.getTimeFrom();
          var currentPOSPKey = liCurrentPOS.getPosId();
          var posContentPKey = liCurrentPOS.getPosContentPKey();
          var bCreateSurvey;
          var idxJobDef;
          var newLiSurvey;
          var liJobDefinition;
          var jobDefs;

          //Add Matrix Surveys
          var currentPOSColumnSurvey;

          if (Utils.isEmptyString(sProductPrefix)) {
            sProductPrefix = "";
          }

          var addPrefixZeros = function (maxLength, value) {
            var prefixedValue = "" + value;
            while (prefixedValue.length < maxLength) {
              prefixedValue = "0" + prefixedValue;
            }
            return prefixedValue;
          };
          var sortFieldLength = 5;
          for (var key in currentPOSColumnSurveys.data) {
            currentPOSColumnSurvey = currentPOSColumnSurveys.get(key);

            // Check whether the question has already been answered in this call
            dicKey = currentPOSColumnSurvey.getJobDefinitionMetaPKey();
            bCreateSurvey = !(dicKey in dicExistingJobs);

            if (bCreateSurvey) {
              var newLiColumnSurvey = {
                "pKey": PKey.next(),
                "prdMainPKey": prdMainPKey,
                "posId": posIdParam,
                "surveyText": currentPOSColumnSurvey.getJobDefinitionMetaText(),
                "jobDefinitionListText": sStandardACtivities,
                "dataType": currentPOSColumnSurvey.getDataType(),
                "dataLength": currentPOSColumnSurvey.getDataLength(),
                "toggleId": currentPOSColumnSurvey.getToggleId(),
                "useStepper": currentPOSColumnSurvey.getUseStepper(),
                "stepSize": currentPOSColumnSurvey.getStepSize(),
                "considerMinValue": currentPOSColumnSurvey.getConsiderMinValue(),
                "minValue": currentPOSColumnSurvey.getMinValue(),
                "minDatePolicy": currentPOSColumnSurvey.getMinDatePolicy(),
                "considerMaxValue": currentPOSColumnSurvey.getConsiderMaxValue(),
                "maxValue": currentPOSColumnSurvey.getMaxValue(),
                "decimalPlaces": currentPOSColumnSurvey.getDecimalPlaces(),
                "maxDatePolicy": currentPOSColumnSurvey.getMaxDatePolicy(),
                "bpaMainPKey": bpaMainPKey,
                "clbMainPKey": clbMainPKey,
                "done": "0",
                "jobActionSuccess": " ",
                "jobDefinitionMetaPKey": currentPOSColumnSurvey.getJobDefinitionMetaPKey(),
                "jobDefinitionPKey": " ",
                "jobMetaPKey": currentPOSColumnSurvey.getJobMetaPKey(),
                "jobListPKey": " ",
                "jobDefListPKey": " ",
                "mandatory": currentPOSColumnSurvey.getMandatory(),
                "mandatoryImageId": (currentPOSColumnSurvey.getMandatory() == "1") ? "Mandatory" : "EmptyImage",
                "manual": "0",
                "sort": "" + currentPOSColumnSurvey.getDisplayColumnIndex(),
                "visitDate": referenceDate,
                "visitTime": timeFrom,
                "clbPOSCheckPKey": currentPOSPKey,
                "pOS": ((currentPOSColumnSurvey.getMeasureType() === "Store") ? "0" : "1"),
                "listed": listed,
                "planned": planned,
                "prdPOSContentPKey": posContentPKey,
                "targetValueColumn": currentPOSColumnSurvey.getTargetValueColumn(),
                "defaultValue": " ",
                "lastValue": " ",
                "history": " ",
                "targetValue": " ",
                "thresholdViolation": "No",
                "dataWareHouseKey": currentPOSColumnSurvey.getDataWareHouseKey(),
                "groupSort": " " + addPrefixZeros(sortFieldLength, currentPOSColumnSurvey.getDisplayColumnIndex()),
                "hide": "0",
                "value": liSurveyProduct["get" + currentPOSColumnSurvey.getDisplayColumnNameCapitalized()]()
              };
              if (bConsiderTargetValues && currentPOSColumnSurvey.getPresetting() === "TargetValue" && currentPOSColumnSurvey.getTargetValueColumn() != "0" && currentPOSColumnSurvey.getTargetValueColumn() != " ") {
                newLiColumnSurvey.targetValue = liSurveyProduct["getPresetting" + currentPOSColumnSurvey.getTargetValueColumn()]();
                // Bug fix (legacy + Core): DsLoJobDefinitionMetas strips the "Dom" prefix via
                // substr(Name,4), so getToggleId() always returns "PrdDistributed". The previous check
                // compared against "DomPrdDistributed" and silently never matched in either mode.
                // Empty-string guard added because Core pre-loads ' ' (not "0") for unanswered columns.
                if (currentPOSColumnSurvey.getToggleId() == "PrdDistributed" && (Utils.isEmptyString(newLiColumnSurvey.value) || newLiColumnSurvey.value == "0")) {
                  newLiColumnSurvey.value = 'Distributed';
                }
              }
              else if (currentPOSColumnSurvey.getToggleId() == "PrdDistributed" && newLiColumnSurvey.value == "0") {
                newLiColumnSurvey.value = 'Distributed';
              }

              var isManualMatrixSurvey = !loProducts.isJDLPKeyMatch(currentPOSColumnSurvey.getJobDefListPKeys(), liSurveyProduct.getJDLPKeys());
              if (isManualMatrixSurvey || liSurveyProduct.getIsProductAddedManually() == "1") {
                newLiColumnSurvey.manual = "1";
              }

              if (newLiColumnSurvey.value == "NaN") {
                newLiColumnSurvey.value = "0";
              }

              // Track whether this matrix proxy was bound to an existing answered RVKPI.
              // When true, the proxy is just a UI projection of an already-persisted record —
              // saveCoreSurveys must skip it (otherwise it goes through the INSERT branch
              // and creates a duplicate RVKPI on every reopen-and-save cycle).
              var boundToAnsweredRvkpi = false;
              if (Utils.isCoreMode()) {
                // Pre-loaded survey slots (DsLoSurveys Block 1) have prdMainPKey=' ' when unanswered,
                // so they never appear in existingJobMainSurveys. Look them up by jobDefinitionMetaPKey
                // to get the real AssessmentTask.Id — required field on RetailVisitKpi.
                // On reopen after save: an answered RVKPI row (done='1') also appears here with the
                // real RVKPI.Id as pKey. Copy its identity fields so SaveAsync issues UPDATE instead
                // of INSERT on the next save.
                var coreSlots = loSurveys.getItemsByParam({
                  "jobDefinitionMetaPKey": currentPOSColumnSurvey.getJobDefinitionMetaPKey()
                });
                for (var iCoreSlot = 0; iCoreSlot < coreSlots.length; iCoreSlot++) {
                  var coreSlot = coreSlots[iCoreSlot];
                  if (!Utils.isEmptyString(coreSlot.getJobListPKey())) {
                    if (Utils.isEmptyString(newLiColumnSurvey.jobListPKey)) {
                      newLiColumnSurvey.jobListPKey    = coreSlot.getJobListPKey();
                      newLiColumnSurvey.jobDefListPKey = coreSlot.getJobDefListPKey();
                    }
                    // Answered RVKPI for this specific product — copy its Id and value so SaveAsync
                    // uses changeType "U" (UPDATE) instead of "N" (INSERT), and the UI shows the
                    // saved answer on reopen.
                    if (coreSlot.getDone() === '1' && coreSlot.getPrdMainPKey() === prdMainPKey) {
                      newLiColumnSurvey.pKey              = coreSlot.getPKey();
                      newLiColumnSurvey.jobDefinitionPKey = coreSlot.getJobDefinitionPKey();
                      newLiColumnSurvey.value             = coreSlot.getValue();
                      newLiColumnSurvey.done              = coreSlot.getDone();
                      if (typeof coreSlot.getAivPKey === 'function') {
                        newLiColumnSurvey.aivPKey = coreSlot.getAivPKey();
                      }
                      // Carry the reloaded RetailVisitKpi.Id onto the rebuilt matrix proxy. On
                      // reopen-and-resave, onSurveyChanged rebuilds this proxy via getSurveys and
                      // appends it alongside the DB-reloaded slot; without rvkpiPKey the proxy reaches
                      // saveCoreSurveys with an empty rvkpiPKey, so isNewRvkpi is true and it takes the
                      // INSERT branch — duplicating the RVKPI. Copying it here (parallel to aivPKey
                      // above) routes the proxy to UPDATE, keeping one RVKPI + one AIV per answer.
                      newLiColumnSurvey.rvkpiPKey = coreSlot.getRvkpiPKey();
                      boundToAnsweredRvkpi = true;
                    }
                  }
                }

                // If no AT exists yet for this visit, jobDefListPKey is still empty.
                // Find the correct standard ATD by matching the column's jobDefinitionMetaPKey
                // against LoJobDefinitions entries with standardJobs='1'. This gives SaveAsync
                // a valid AssessmentTaskDefinitionId so it can create the AT on first save.
                // (LoSurveyColumns.jobDefListPKeys is never populated — match via AID pKey instead.)
                if (Utils.isEmptyString(newLiColumnSurvey.jobDefListPKey)) {
                  var stdAtdItems = me.getLoJobDefinitions().getItemsByParamArray([
                    { "standardJobs": "1" },
                    { "jobDefinitionMetaPKey": currentPOSColumnSurvey.getJobDefinitionMetaPKey() }
                  ]);
                  if (stdAtdItems.length > 0) {
                    newLiColumnSurvey.jobDefListPKey = stdAtdItems[0].getJobDefListPKey();
                  }
                }
              }

              if (Utils.isCoreMode() && boundToAnsweredRvkpi) {
                // Matrix proxy shares its pKey with an already-persisted RVKPI loaded by the DS.
                // Mark PERSISTED so saveCoreSurveys (line ~256) filters it out — otherwise both
                // the non-matrix and this matrix proxy enter answeredSurveys and the
                // isNewRvkpi heuristic routes both through the INSERT branch (since pKey still
                // starts with Local_ until Core sync rewrites it), creating duplicate RVKPIs.
                newLiColumnSurvey.objectStatus = STATE.PERSISTED;
              } else {
                newLiColumnSurvey.objectStatus = STATE.NEW;
              }
              surveylist.push(newLiColumnSurvey);
            }
          }

          for (idxJDL = 0; idxJDL < JDLPKeys.length; idxJDL++) {
            sCurrentJDLPKey = JDLPKeys[idxJDL];
            if (sLastJDLPKey !== sCurrentJDLPKey) {
              jobDefs = me.getLoJobDefinitions().getItemsByParam({
                "jobMetaId": "Survey",
                "pOS": liCurrentPOS.getIsPOS(),
                "jobDefListPKey": sCurrentJDLPKey
              });

              for (idxJobDef = 0; idxJobDef < jobDefs.length; idxJobDef++) {
                liJobDefinition = jobDefs[idxJobDef];

                // Check whether the question has already been answered in this call or a in a previous call
                dicKey = liJobDefinition.getJobDefinitionPKey() + liJobDefinition.getJobListPKey();
                bCreateSurvey = !(dicKey in dicExistingJobs);
                var isCurrentCallJob = false;
                if(!Utils.isEmptyString(dicExistingJobs[dicKey])){
                  isCurrentCallJob = dicExistingJobs[dicKey].getClbMainPKey() == me.getClbMainPKey();
                }
                var wasAnsweredInThisCall = dicKey in dicExistingJobs && isCurrentCallJob;

                if (bCreateSurvey || (!wasAnsweredInThisCall && liJobDefinition.presetting !== "LastValue")) {
                  newLiSurvey = {
                    "pKey": PKey.next(),
                    "prdMainPKey": prdMainPKey,
                    "posId": posIdParam,
                    "surveyText": liJobDefinition.getJobDefinitionMetaText(),
                    "jobDefinitionListText": liJobDefinition.getJobDefinitionListText(),
                    "dataType": liJobDefinition.getDataType(),
                    "dataLength": liJobDefinition.getDataLength(),
                    "toggleId": liJobDefinition.getToggleId(),
                    "useStepper": liJobDefinition.getUseStepper(),
                    "stepSize": liJobDefinition.getStepSize(),
                    "considerMinValue": liJobDefinition.getConsiderMinValue(),
                    "minValue": liJobDefinition.getMinValue(),
                    "minDatePolicy": liJobDefinition.getMinDatePolicy(),
                    "considerMaxValue": liJobDefinition.getConsiderMaxValue(),
                    "maxValue": liJobDefinition.getMaxValue(),
                    "decimalPlaces": liJobDefinition.getDecimalPlaces(),
                    "maxDatePolicy": liJobDefinition.getMaxDatePolicy(),
                    "bpaMainPKey": bpaMainPKey,
                    "clbMainPKey": clbMainPKey,
                    "done": "0",
                    "jobActionSuccess": liJobDefinition.getJobActionSuccess(),
                    "jobDefinitionMetaPKey": liJobDefinition.getJobDefinitionMetaPKey(),
                    "jobDefinitionPKey": liJobDefinition.getJobDefinitionPKey(),
                    "jobMetaPKey": liJobDefinition.getJobMetaPKey(),
                    "jobListPKey": liJobDefinition.getJobListPKey(),
                    "jobDefListPKey": liJobDefinition.getJobDefListPKey(),
                    "mandatory": liJobDefinition.getMandatory(),
                    "mandatoryImageId": (liJobDefinition.getMandatory() == "1") ? "Mandatory" : "EmptyImage",
                    "manual": (liSurveyProduct.getIsProductAddedManually() == "1") ? "1" : "0",
                    "sort": liJobDefinition.getSort(),
                    "visitDate": referenceDate,
                    "visitTime": timeFrom,
                    "clbPOSCheckPKey": currentPOSPKey,
                    "pOS": liJobDefinition.getPOS(),
                    "listed": listed,
                    "planned": planned,
                    "prdPOSContentPKey": posContentPKey,
                    "targetValueColumn": liJobDefinition.getTargetValueColumn(),
                    "value" : (!Utils.isEmptyString(liJobDefinition.getDefaultValue()) && liJobDefinition.getDataType() === "Date") ? liJobDefinition.getDefaultValue() : " ",
                    "defaultValue" : (!Utils.isEmptyString(liJobDefinition.getDefaultValue()) && liJobDefinition.getDataType() === "Date") ? liJobDefinition.getDefaultValue() : " ",
                    "lastValue": " ",
                    "history": " ",
                    "targetValue": " ",
                    "thresholdViolation": "No",
                    "dataWareHouseKey": liJobDefinition.getDataWareHouseKey(),
                    // When a column match exists: AT.Id + ATD.Id + zero-padded column index groups matrix entries.
                    // When no column match (standard activity without a display column):
                    //   Core: ' ' + ATD.Id — DsLoSurveys pre-loads answered rows with groupSort = ATD.Id + ATD.Id
                    //         (no leading space), so the leading space ensures new items sort after answered ones.
                    //   Legacy: plain ' ' (original behaviour unchanged).
                    "groupSort": Utils.isDefined(currentPOSColumnSurvey) ? liJobDefinition.getJobListPKey() + liJobDefinition.getJobDefListPKey() + addPrefixZeros(sortFieldLength, currentPOSColumnSurvey.getDisplayColumnIndex()) : (Utils.isCoreMode() ? ' ' + liJobDefinition.getJobDefListPKey() : " "),
                    "hide": (liJobDefinition.getIsMatrixSurvey() == "1") ? "1" : "0"
                  };
                  if (bConsiderTargetValues && liJobDefinition.getPresetting() === "TargetValue" && liJobDefinition.getTargetValueColumn() != "0" && liJobDefinition.getTargetValueColumn() != " ") {
                    newLiSurvey.targetValue = liSurveyProduct["getPresetting" + liJobDefinition.getTargetValueColumn()]();
                    newLiSurvey.value = newLiSurvey.targetValue;
                    if (liJobDefinition.getToggleId() == "PrdDistributed" && (Utils.isEmptyString(newLiSurvey.value) || newLiSurvey.value == "0")) {
                      newLiSurvey.value = 'Distributed';
                    }
                  }
                  // Bug fix (legacy + Core): see column survey comment above — getToggleId() returns
                  // "PrdDistributed" (Dom prefix stripped by DsLoJobDefinitionMetas). Also added
                  // empty-string guard because Core pre-loads ' ' for unanswered distribution columns.
                  else if(liJobDefinition.getToggleId() == "PrdDistributed" && (Utils.isEmptyString(newLiSurvey.value) || newLiSurvey.value == "0")) {
                    newLiSurvey.value = 'Distributed';
                  }

                  newLiSurvey.objectStatus = STATE.NEW;
                  surveylist.push(newLiSurvey);
                }
                else {
                  
                  if (dicExistingJobs[dicKey] != " ")
                    {
                      if (liJobDefinition.getIsMatrixSurvey() == "0") {
                        deferreds.push(dicExistingJobs[dicKey].setJobDefinitionListText(liJobDefinition.getJobDefinitionListText()));
                        deferreds.push(dicExistingJobs[dicKey].setHide("0"));
                        if (Utils.isCoreMode()) {
                          // DsLoSurveys sets groupSort = ATD.Id + ATD.Id (no leading space) so
                          // answered items sorted before Standard Survey (' 00001', ' 00002'…).
                          // Prefix a space so the item sorts with its ATD group. ATD.Id starts
                          // with '0Z4…' which is lexicographically greater than '00001', so
                          // ' ' + ATD.Id naturally falls after all Standard Survey entries.
                          deferreds.push(dicExistingJobs[dicKey].setGroupSort(' ' + liJobDefinition.getJobDefListPKey()));
                        }
                        if(liSurveyProduct.getIsProductAddedManually() !== "1" || (liSurveyProduct.getIsProductAddedManually() == "1" && dicExistingJobs[dicKey].getDone() !== "1")) {
                          deferreds.push(dicExistingJobs[dicKey].setObjectStatus(STATE.PERSISTED));
                        }
                      }
                      if (Utils.startsWith(dicExistingJobs[dicKey].getPKey(), 'Local___xxx')) {
                        deferreds.push(dicExistingJobs[dicKey].setClbMainPKey(me.getClbMainPKey()));
                        deferreds.push(dicExistingJobs[dicKey].setPKey(PKey.next()));
                      }
                  
                	}
                }
              }
            }
            sLastJDLPKey = sCurrentJDLPKey;
          }
          if (surveylist.length > 0) {
            loSurveys.addItems(surveylist);
          }
          deferreds.push(liSurveyProduct.setSurveysInitialized("1"));
          deferreds.push(liSurveyProduct.setIsSurveyInitializedByManualPrdAdd("1"));
        }
        else {
          loSurveys.setFilterArray([ {"done" : "0", "op" : "EQ"}, {"objectStatus" : STATE.PERSISTED, "op" : "EQ"} ]);
          var items = loSurveys.getItems();

          for (var i=0; i < items.length; i++) {
            items[i].objectStatus = STATE.NEW;
          }
          loSurveys.resetFilter("done");
          loSurveys.resetFilter("objectStatus");
        }
      }
    }
  }
}
promise = when.all(deferreds);

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}