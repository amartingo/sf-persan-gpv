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
 * @function filterProductsByQuickFilter
 * @this BoCall
 * @kind businessobject
 * @namespace CORE
 * @param {Object} items
 * @param {String} isPromotionFilterSet
 * @param {String} isDiscrepanciesFilterSet
 */
function filterProductsByQuickFilter(items, isPromotionFilterSet, isDiscrepanciesFilterSet){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var loProductCategoryFilter = me.getLoProductCategoryFilter();
var loCurrentSurveyProducts = me.getBoJobManager().getLoCurrentSurveyProducts();

var previousAppliedGroup = loProductCategoryFilter.getItemsByParam({"isSelected": true});
var currentAppliedGroup = loProductCategoryFilter.getItemsByParam({"filterValue": items[0].filterValue});

// Reset the field that the active datasource actually populates:
// Core uses `categoryText` (root ProductCategory.Name) since Product2.Category__c is deprecated;
// legacy keeps the `category` picklist field.
if(Utils.isCoreMode()){
  loCurrentSurveyProducts.resetFilter("categoryText");
} else {
  loCurrentSurveyProducts.resetFilter("category");
}

//Update LoProductCategoryFilter with current filter
// Note: re-tapping an already-selected chip is intentionally a no-op for chip state
// (both branches fall through). The data-layer filter is still re-applied in the block below.
if(previousAppliedGroup.length > 0 && previousAppliedGroup[0].getFilterValue() !== items[0].filterValue){
  previousAppliedGroup[0].setIsSelected(false);
  if(items[0].specialOption !== "CLEAR" && currentAppliedGroup.length > 0){
    currentAppliedGroup[0].setIsSelected(true);
  }
} else if(previousAppliedGroup.length === 0 && items[0].specialOption !== "CLEAR" && currentAppliedGroup.length > 0){
  currentAppliedGroup[0].setIsSelected(true);
}

//Apply filter on survey item list
if(items[0].specialOption !== "CLEAR"){
  var filterArray = [];
  var filterValue = items[0].filterValue;
  me.setCategoryQuickFilterCache(filterValue);

  //Quick filter in combination of other applied filters
  if(isPromotionFilterSet == "1"){
    filterArray.push({"planned": "1", "op": "EQ"});
  }
  if(isDiscrepanciesFilterSet == "1"){
    filterArray.push({"hasDiscrepance": "1", "op": "EQ"});
  }
  // Same reasoning as the resetFilter above: the field name must match the column emitted by the active datasource.
  if(Utils.isCoreMode()){
    filterArray.push({"categoryText": filterValue, "op": "EQ"});
  } else {
    filterArray.push({"category": filterValue, "op": "EQ"});
  }

  loCurrentSurveyProducts.resetFilter("planned");
  loCurrentSurveyProducts.resetFilter("hasDiscrepance");
  loCurrentSurveyProducts.setFilterArray(filterArray);
} else{
  me.setCategoryQuickFilterCache(null);
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    
}