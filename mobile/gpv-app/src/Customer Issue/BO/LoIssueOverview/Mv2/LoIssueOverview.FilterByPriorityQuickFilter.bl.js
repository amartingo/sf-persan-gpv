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
 * @function filterByPriorityQuickFilter
 * @this LoIssueOverview
 * @kind listobject
 * @namespace CORE
 * @param {Object} items
 * @param {Object} priorityQuickFilter
 */
function filterByPriorityQuickFilter(items, priorityQuickFilter){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var selectedValue = items[0].specialOption;

priorityQuickFilter.setSelectedOption(selectedValue);

// upsertFilter adds/replaces only this dimension's entry; resetFilter clears it. Both AND-compose
// safely with other dimensions (State, DueDate, ...). Do NOT use setFilter / setFilterArray
// here — they don't reliably compose across multiple fields.
if (selectedValue !== "All") {
  me.upsertFilter("priority", selectedValue, "EQ");
} else {
  me.resetFilter("priority");
}

var filteredItems = me.getItems();
me.setCurrentByPKey(filteredItems.length > 0 ? filteredItems[0].getPKey() : undefined);

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////


}
