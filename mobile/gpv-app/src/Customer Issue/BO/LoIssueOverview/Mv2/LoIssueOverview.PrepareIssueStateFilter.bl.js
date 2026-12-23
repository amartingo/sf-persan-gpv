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
 * @function prepareIssueStateFilter
 * @this LoIssueOverview
 * @kind listobject
 * @async
 * @namespace CORE
 * @returns promise
 */
function prepareIssueStateFilter(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var promise = BoFactory.createListAsync("LoGenericOption", {}).then(function(filterList) {
  filterList.addListItems([
    {
      "pKey": PKey.next(),
      "value": "All",
      "displayValue": Localization.resolve("CustomerTasks_AllIssues", "All Issues"),
      "isSelected": false,
      "icon": "StatusLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "OnlyActive",
      "displayValue": Localization.resolve("CustomerTasks_OnlyActive", "Only Active"),
      "isSelected": true,
      "icon": "OnlyActiveLumina"
    }
  ]);

  // Apply the initial filter matching the pre-selected option. upsertFilter adds/replaces this
  // dimension's entry while preserving any other active filters.
  me.upsertFilter("filterOpen", "1", "EQ");

  return filterList;
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
