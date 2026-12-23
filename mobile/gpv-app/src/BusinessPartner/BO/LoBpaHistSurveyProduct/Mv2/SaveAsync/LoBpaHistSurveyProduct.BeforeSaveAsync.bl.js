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
 * @this LoBpaHistSurveyProduct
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

var promise;

if(Utils.isCoreMode()){
  // Core data model: Historic_Product__c was a single table; Core splits the same record
  // across AssortmentProduct (leaf) + Assortment + StoreAssortment (parents). Before the
  // default save can write the AssortmentProduct leaves, every NEW_DIRTY row needs its
  // parent Assortment.Id stamped on `historicProductAssortmentId`. We use a 3-tier
  // find-or-create strategy and only fall through to creating new parents on a true cold start.

  var allItems  = me.getAllItems();
  var newDirty  = [];
  var i;
  for(i = 0; i < allItems.length; i++){
    if(allItems[i].getObjectStatus() === me.self.STATE_NEW_DIRTY && Utils.isEmptyString(allItems[i].getHistoricProductAssortmentId())){
      newDirty.push(allItems[i]);
    }
  }

  if(newDirty.length === 0){
    promise = Facade.saveListAsync(me);
  } else {
    var bpaCustomerPKey = newDirty[0].getBpaCustomerPKey();
    var clbMetaPKey     = newDirty[0].getClbMetaPKey();

    // Tier 1 — find the parent Assortment.Id to stamp on the new rows by scanning the LO
    // for any sibling row that already carries it. Includes STATE_DELETED rows: in a
    // delete-then-read within the same session the deleted row still holds the live
    // parent id, and the parent is not removed by save (Gap 6), so reusing it on the
    // new leaves is correct and avoids a DB hit.
    var parentId = "";
    for(i = 0; i < allItems.length; i++){
      if(!Utils.isEmptyString(allItems[i].getHistoricProductAssortmentId()) && allItems[i].getClbMetaPKey() === clbMetaPKey){
        parentId = allItems[i].getHistoricProductAssortmentId();
        break;
      }
    }

    var dataSource = AppManager.getDataSourceByDataSourceName("DsBpaHistSurveyAssortmentLookup");

    var resolveParent;
    if(!Utils.isEmptyString(parentId)){
      resolveParent = when.resolve(parentId);
    } else {
      // Tier 2 — DB lookup for an existing history Assortment for this (account, visit-spec).
      var findStmt = dataSource.getCustomStatement("FindHistoryAssortmentForVisit")({
        bpaCustomerPKey: bpaCustomerPKey,
        clbMetaPKey:     clbMetaPKey
      });
      resolveParent = Facade.executeQueries([findStmt]).then(function(findResult){
        if(findResult[0] && findResult[0][0] && findResult[0][0].Id){
          return findResult[0][0].Id;
        }
        // Tier 3: lookup the active VisitSpecification AssortmentSpec for the user's IOU and the
        // display names for Account + VisitSpec in one round trip, then enqueue inserts for
        // Assortment + StoreAssortment in the framework's transaction.
        var ctxStmt = dataSource.getCustomStatement("FindHistoryAssortmentCreationContext")({
          iouId:           ApplicationContext.get('user').getInternalOrgUnitId(),
          bpaCustomerPKey: bpaCustomerPKey,
          clbMetaPKey:     clbMetaPKey
        });
        return Facade.executeQueries([ctxStmt]).then(function(ctxResult){
          if(!(ctxResult[0] && ctxResult[0][0] && ctxResult[0][0].specId)){
            AppLog.error("No Assortment Specification defined to write an assortment for historic products. There must exist an Assortment Specification with Type 'VisitSpecification'. Please correct! Writing historic products is skipped!");
            // Demote NEW_DIRTY rows to PERSISTED so the default save ignores them and
            // does not violate the Assortment FK. Other rows (non-newDirty, STATE_DELETED) save normally.
            newDirty.forEach(function(item){
              item.setObjectStatusFrozen(true);
              item.setObjectStatus(me.self.STATE_UNMODIFIED);
              item.setObjectStatusFrozen(false);
            });
            return "";
          }
          var specId           = ctxResult[0][0].specId;
          var accountName      = ctxResult[0][0].accountName;
          var visitSpecName    = ctxResult[0][0].visitSpecName;
          // Compose the human-readable Assortment.Name. Truncate to 255 to respect the SF Text(255) limit.
          var historyAssortmentName = (accountName || "") + " - " + (visitSpecName || "");
          if(historyAssortmentName.length > 255){
            historyAssortmentName = historyAssortmentName.substring(0, 255);
          }
          // SF requires StartDate on Assortment / StoreAssortment / AssortmentProduct on insert.
          // Stamp today / maxDate so all three rows in the chain pass the required-field check.
          var historyStartDate = Utils.createAnsiDateToday();
          var historyEndDate   = Utils.convertAnsiDateTime2AnsiDate(Utils.getMaxDate());
          var newAssortmentId  = PKey.next();
          var newStoreAssortId = PKey.next();
          // mapping must be a non-empty object — the framework writes only fields whose
          // `data` key has an entry in `mapping`. Identity mapping keeps data keys aligned
          // with the SF column names.
          var assortmentInsert = Facade.putTrackedObjectInTransaction({
            name:        "Assortment",
            idAttribute: "Id",
            idProperty:  "pKey",
            changeType:  "N",
            mapping: {
              Id:               "Id",
              Name:             "Name",
              Type:             "Type",
              AssortmentSpecId: "AssortmentSpecId",
              VisitSpecId:      "VisitSpecId",
              StartDate:        "StartDate",
              EndDate:          "EndDate",
            },
            data: {
              Id:               newAssortmentId,
              Name:             historyAssortmentName,
              Type:             "VisitSpecification",
              AssortmentSpecId: specId,
              VisitSpecId:      clbMetaPKey,
              StartDate:        historyStartDate,
              EndDate:          historyEndDate,
            }
          });
          var storeAssortInsert = Facade.putTrackedObjectInTransaction({
            name:        "StoreAssortment",
            idAttribute: "Id",
            idProperty:  "pKey",
            changeType:  "N",
            mapping: {
              Id:                    "Id",
              AssortmentId:          "AssortmentId",
              AccountId:             "AccountId",
              StartDate:             "StartDate",
              EndDate:               "EndDate",
            },
            data: {
              Id:                    newStoreAssortId,
              AssortmentId:          newAssortmentId,
              AccountId:             bpaCustomerPKey,
              StartDate:             historyStartDate,
              EndDate:               historyEndDate,
            }
          });
          return when.all([assortmentInsert, storeAssortInsert]).then(function(){
            return newAssortmentId;
          });
        });
      });
    }

    promise = resolveParent.then(function(resolvedParentId){
      if(!Utils.isEmptyString(resolvedParentId)){
        // SF requires StartDate on AssortmentProduct on insert; stamp today / maxDate on every
        // NEW_DIRTY leaf so the framework default save uploads them populated.
        var leafStartDate = Utils.createAnsiDateToday();
        var leafEndDate   = Utils.convertAnsiDateTime2AnsiDate(Utils.getMaxDate());
        newDirty.forEach(function(item){
          item.setObjectStatusFrozen(true);
          item.setHistoricProductAssortmentId(resolvedParentId);
          item.setStartDate(leafStartDate);
          item.setEndDate(leafEndDate);
          item.setObjectStatusFrozen(false);
        });
      }
      //This also handles the delete case of historic products!
      return Facade.saveListAsync(me);
    });
  }
} else {
  promise=Facade.saveListAsync(this);
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}