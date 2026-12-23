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
 * @function prepareTodoDueDateFilter
 * @this LoToDoOverview
 * @kind listobject
 * @async
 * @namespace CORE
 * @returns promise
 */
function prepareTodoDueDateFilter(){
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
      "value": "all",
      "displayValue": Localization.resolve("UserTasks_AllDueDates", "All Due Dates"),
      "isSelected": true,
      "icon": "AllLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "overdue",
      "displayValue": Localization.resolve("UserTasks_OverdueTasks", "Overdue Tasks"),
      "isSelected": false,
      "icon": "OverdueLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "today",
      "displayValue": Localization.resolve("UserTasks_DueToday", "Due Today"),
      "isSelected": false,
      "icon": "DueTodayLumina"
    },
    {
      "pKey": PKey.next(),
      "value": "tomorrow",
      "displayValue": Localization.resolve("UserTasks_DueTomorrow", "Due Tomorrow"),
      "isSelected": false,
      "icon": "DueTomorrowLumina"
    }
  ]);

  return filterList;
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
