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
 * @function prepareIssueDueDateFilter
 * @this LoIssueOverview
 * @kind listobject
 * @async
 * @namespace CORE
 * @returns promise
 */
function prepareIssueDueDateFilter(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var promise = BoFactory.createListAsync("LoGenericOption", {}).then(function(filterList) {
  filterList.addListItems([
    // Option values match LiIssueOverview.dueDateKind directly so the filter handler can
    // pass them through without translation. The "all" sentinel is the default (no filter
    // pushed); "overdue" / "today" / "tomorrow" map 1:1 onto the field values written by
    // LoIssueOverview.AfterLoadAsync / AfterSaveAsync.
    {
      "pKey": PKey.next(),
      "value": "all",
      "displayValue": Localization.resolve("CustomerTasks_AllDueDates", "All Due Dates"),
      "isSelected": true,
      "icon": "AllLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "overdue",
      "displayValue": Localization.resolve("CustomerTasks_OverdueTasks", "Overdue Tasks"),
      "isSelected": false,
      "icon": "OverdueLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "today",
      "displayValue": Localization.resolve("CustomerTasks_DueToday", "Due Today"),
      "isSelected": false,
      "icon": "DueTodayLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "tomorrow",
      "displayValue": Localization.resolve("CustomerTasks_DueTomorrow", "Due Tomorrow"),
      "isSelected": false,
      "icon": "DueTomorrowLumina"
    }
  ]);

  // No filter applied initially (default option is "All")
  return filterList;
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
