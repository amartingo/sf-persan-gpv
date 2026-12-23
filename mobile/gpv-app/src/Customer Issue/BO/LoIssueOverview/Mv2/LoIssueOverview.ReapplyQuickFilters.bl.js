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
 * @description Reapplies the selected state, priority, and due-date quick filters after Release, Complete, or Cancel reloads the overview list, so a reload does not show tasks the current filter should hide.
 * @function reapplyQuickFilters
 * @this LoIssueOverview
 * @kind listobject
 * @namespace CORE
 * @param {LoGenericOption} stateQuickFilter
 * @param {LoGenericOption} priorityQuickFilter
 * @param {LoGenericOption} dueDateQuickFilter
 * @param {BoIssue} issueDetail
 */
function reapplyQuickFilters(stateQuickFilter, priorityQuickFilter, dueDateQuickFilter, issueDetail){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

function selectedValueOf(filterList) {
  if (!Utils.isDefined(filterList) || !Utils.isDefined(filterList.getAllItems)) {
    return undefined;
  }
  var options = filterList.getAllItems();
  for (var i = 0; i < options.length; i++) {
    var selected = options[i].getIsSelected();
    if (selected === true || selected === "1" || selected === 1) {
      return options[i].getValue();
    }
  }
  return undefined;
}

var stateValue = selectedValueOf(stateQuickFilter);
if (stateValue === "OnlyActive") {
  me.upsertFilter("filterOpen", "1", "EQ");
} else if (stateValue === "All") {
  me.resetFilter("filterOpen");
}

var priorityValue = selectedValueOf(priorityQuickFilter);
if (Utils.isDefined(priorityValue) && priorityValue !== "All") {
  me.upsertFilter("priority", priorityValue, "EQ");
} else if (priorityValue === "All") {
  me.resetFilter("priority");
}

var dueDateValue = selectedValueOf(dueDateQuickFilter);
if (Utils.isDefined(dueDateValue) && dueDateValue !== "all") {
  me.upsertFilter("dueDateKind", dueDateValue, "EQ");
} else if (dueDateValue === "all") {
  me.resetFilter("dueDateKind");
}

var filteredItems = me.getItems();
var keepPKey = Utils.isDefined(issueDetail) ? issueDetail.getPKey() : undefined;
var keepVisible = false;
if (Utils.isDefined(keepPKey)) {
  for (var j = 0; j < filteredItems.length; j++) {
    if (filteredItems[j].getPKey() === keepPKey) {
      keepVisible = true;
      break;
    }
  }
}
if (keepVisible) {
  me.setCurrentByPKey(keepPKey);
} else if (filteredItems.length > 0) {
  me.setCurrentByPKey(filteredItems[0].getPKey());
} else {
  me.setCurrentByPKey(undefined);
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////


}
