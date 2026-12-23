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
 * @function prepareTodoPriorityFilter
 * @this LoToDoOverview
 * @kind listobject
 * @async
 * @namespace CORE
 * @returns promise
 */
function prepareTodoPriorityFilter(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var promise = BoFactory.createListAsync("LoGenericOption", {}).then(function(filterList) {
  var priorityLabel = Localization.resolve("UserTasks_Priority", "Priority");
  var items = [
    {
      "pKey": PKey.next(),
      "value": "All",
      "displayValue": Localization.resolve("UserTasks_AllPriority", "All Priority"),
      "isSelected": true,
      "icon": "PriorityLumina"
    }
  ];

  // Per-tier option icons keyed by toggle code (A/B/C). Falls back to the generic priority
  // icon for any tier outside the standard ABC set.
  var priorityIcons = { "A": "PriorityALumina", "B": "PriorityBLumina", "C": "PriorityCLumina" };

  var toggleList = Utils.getToggleListObject("ABC");
  var toggleItems = toggleList ? toggleList.getAllItems() : [];
  for (var i = 0; i < toggleItems.length; i++) {
    var t = toggleItems[i];
    items.push({
      "pKey": PKey.next(),
      "value": t.getCode(),
      "displayValue": priorityLabel + " " + t.getText(),
      "isSelected": false,
      "icon": priorityIcons[t.getCode()] || "PriorityLumina"
    });
  }

  filterList.addListItems(items);

  return filterList;
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
