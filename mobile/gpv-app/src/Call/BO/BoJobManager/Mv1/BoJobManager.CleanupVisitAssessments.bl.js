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
 * the name of the contract file. The filename format is "@this . @function .bl.js".
 * For example, LoVisit.BeforeLoadAsync.bl.js
 * -> function: Name of the businessLogic function.
 * -> this: The LO, BO, or LU object that this function belongs to (and it is part of the filename).
 * -> kind: Type of object this function belongs to. Most common value is "businessobject".
 * -> async: If declared as async then the function should return a promise.
 * -> param: List of parameters the function accepts. Make sure the parameters match the function signature.
 * -> module: Use CORE or CUSTOM. If you are a Salesforce client or an implementation partner, always use CUSTOM to enable a seamless release upgrade.
 * -> maxRuntime: Maximum time this function is allowed to run, takes integer value in ms. If the max time is exceeded, error is logged.
 * -> returns: Type and variable name in which the return value is stored.
 * @function cleanupVisitAssessments
 * @this BoJobManager
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @description Cleans up visit-related assessment entities (AssessmentIndValue, RetailVisitKpi, AssessmentTask) when a Visit is cancelled or deleted in Core Data Model. Participates in the caller's transaction (does NOT start/commit its own). Does NOT handle the Visit record itself - that is saved by BoCall.SaveAsync via BoSfHelper.
 * @param {String} visitPKey - The Visit (Call) primary key
 * @param {Boolean} isDeleted - true for deletion (hard delete), false for cancellation (soft delete/demagnetize)
 * @returns promise
 */
function cleanupVisitAssessments(visitPKey, isDeleted){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

  if (!Utils.isCoreMode()) {
    return when.resolve();
  }

  var jobManagerDataSource = AppManager.getDataSourceByDataSourceName("DsBoJobManager");

  // Prepare custom statements to fetch child records
  var aivStmt = jobManagerDataSource.getCustomStatement("GetAssessmentIndValuesByVisit")({
    clbMainPKey: visitPKey
  });
  var rvkpiStmt = jobManagerDataSource.getCustomStatement("GetRetailVisitKpisByVisit")({
    clbMainPKey: visitPKey
  });
  var atStmt = jobManagerDataSource.getCustomStatement("GetAssessmentTasksWithStandardFlagByVisit")({
    clbMainPKey: visitPKey
  });

  var coreAivRows = [];
  var coreRvkpiRows = [];
  var coreAtDetailsRows = [];

  // Execute cleanup in strict sequence
  var promise = Facade.executeQueries([aivStmt, rvkpiStmt, atStmt])
    .then(function(results) {
      coreAivRows       = results[0] || [];
      coreRvkpiRows     = results[1] || [];
      coreAtDetailsRows = results[2] || [];

      var operationType = isDeleted ? "Deletion" : "Cancellation";
      AppLog.info("BoJobManager.cleanupVisitAssessments [Core " + operationType + "] visitId=" + visitPKey +
        " aivCount=" + coreAivRows.length +
        " rvkpiCount=" + coreRvkpiRows.length +
        " atCount=" + coreAtDetailsRows.length);

      // Note: Transaction management is handled by caller (BoCall.Cancel or BoCall.SetDeleted)
      // Do NOT start/commit transaction here to avoid nested transaction issues

      // Step 1: DELETE AssessmentIndValue records (deepest children first)
      // On Cancel (isDeleted=false), preserve AIV so RVKPI response data is retained.
      if (!isDeleted) {
        return when.resolve();
      }
      return when.all(coreAivRows.map(function(row) {
        return Facade.putTrackedObjectInTransaction({
          name: "AssessmentIndValue",
          idAttribute: "Id",
          idProperty: "pKey",
          mapping: { "pKey": "Id" },
          changeType: "D",
          data: { "pKey": row.Id }
        });
      }));
    })
    .then(function() {
      // Step 2: DELETE RetailVisitKpi records
      // On Cancel (isDeleted=false), preserve RVKPI for the visit — do NOT delete.
      if (!isDeleted) {
        return when.resolve();
      }
      return when.all(coreRvkpiRows.map(function(row) {
        return Facade.putTrackedObjectInTransaction({
          name: "RetailVisitKpi",
          idAttribute: "Id",
          idProperty: "pKey",
          mapping: { "pKey": "Id" },
          changeType: "D",
          data: { "pKey": row.Id }
        });
      }));
    })
    .then(function() {
      // Step 3: Process AssessmentTasks — CONDITIONAL
      return when.all(coreAtDetailsRows.map(function(row) {
        var isStandardTask = row.IsStandardTask == '1';

        if (isStandardTask) {
          // Standard task: different handling for Cancel vs Delete
          if (isDeleted) {
            // Delete operation: hard delete standard task
            return Facade.putTrackedObjectInTransaction({
              name: "AssessmentTask",
              idAttribute: "Id",
              idProperty: "pKey",
              mapping: { "pKey": "Id" },
              changeType: "D",
              data: { "pKey": row.Id }
            });
          } else {
            // Cancel operation: set status to "Cancelled"
            return Facade.putTrackedObjectInTransaction({
              name: "AssessmentTask",
              idAttribute: "Id",
              idProperty: "pKey",
              mapping: { "pKey": "Id", "status": "Status" },
              changeType: "U",
              data: { "pKey": row.Id, "status": BLConstants.ASSESSMENT_TASK.STATUS_CANCELLED }
            });
          }
        } else {
          // Non-standard task: ALWAYS demagnetize (both Cancel and Delete)
          // Task is NOT deleted - kept for future reuse
          return Facade.putTrackedObjectInTransaction({
            name: "AssessmentTask",
            idAttribute: "Id",
            idProperty: "pKey",
            mapping: {
              "pKey": "Id",
              "status": "Status",
              "parentId": "ParentId"
            },
            changeType: "U",
            data: {
              "pKey": row.Id,
              "status": BLConstants.ASSESSMENT_TASK.STATUS_NOT_STARTED,
              "parentId": " "  // Demagnetize: clear visit link
            }
          });
        }
      }));
    })
    .catch(function(error) {
      AppLog.error("BoJobManager.cleanupVisitAssessments FAILED visitId=" + visitPKey +
                   " isDeleted=" + isDeleted +
                   " error=" + (error.message || error));
      // Re-throw so caller knows cleanup failed
      throw error;
    });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
