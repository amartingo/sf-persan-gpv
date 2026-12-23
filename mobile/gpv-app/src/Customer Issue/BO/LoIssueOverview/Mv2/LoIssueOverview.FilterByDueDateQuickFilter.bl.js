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
 * @function filterByDueDateQuickFilter
 * @this LoIssueOverview
 * @kind listobject
 * @namespace CORE
 * @param {Object} items
 * @param {Object} dueDateQuickFilter
 */
function filterByDueDateQuickFilter(items, dueDateQuickFilter){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var selectedValue = items[0].specialOption;

dueDateQuickFilter.setSelectedOption(selectedValue);

// upsertFilter adds/replaces only this dimension's entry; resetFilter clears it. Both AND-compose
// safely with other dimensions (State, Priority, ...). Do NOT use setFilter / setFilterArray
// here — they don't reliably compose across multiple fields.
//
// dueDateKind is the single derived field on LiIssueOverview ("overdue" / "today" /
// "tomorrow" / "none"); see AfterLoadAsync / AfterSaveAsync for how it's populated. Dropdown
// option values match the field values directly, so they pass through without translation.
if (selectedValue !== "all") {
  me.upsertFilter("dueDateKind", selectedValue, "EQ");
} else {
  me.resetFilter("dueDateKind");
}

var filteredItems = me.getItems();
me.setCurrentByPKey(filteredItems.length > 0 ? filteredItems[0].getPKey() : undefined);

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////


}
