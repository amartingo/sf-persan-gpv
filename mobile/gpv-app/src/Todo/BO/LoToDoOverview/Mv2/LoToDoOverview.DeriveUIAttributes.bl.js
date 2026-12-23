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
 * Computes per-item UI display + filter attributes (priorityUIText, priorityBadgeType,
 * dueDateKind) shared between AfterLoadAsync and addItem so newly-added items render
 * identically to loaded ones. Lumina branching is local to this method so callers
 * don't repeat the conditional.
 *
 * @function deriveUIAttributes
 * @this LoToDoOverview
 * @kind listobject
 * @namespace CORE
 */
function deriveUIAttributes(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var isLumina = UxManager.isLuminaEnabled();
var priorityLabel = Localization.resolve("UserTasks_Priority", "Priority");
var overdueText = Localization.resolve("UserTasks_Overdue", "Overdue");
var priorityToBadgeType = { "A": "warning", "B": "info", "C": "neutral" };
var today = Utils.convertDate2Ansi(Utils.createDateNow());
var tomorrow = Utils.addDays2AnsiDate(today, 1);

var items = me.getAllItems();
var minDateAnsi = Utils.getMinDateAnsi();
for (var i = 0; i < items.length; i++) {
  var dueDate = items[i].dueDate;
  // Newly-added items may carry the framework's default datetime-string ("1700-01-01 00:00:00")
  // rather than a 10-char ANSI date; trim to the date portion before comparing.
  if (Utils.isDefined(dueDate) && typeof dueDate === "string" && dueDate.length > 10) {
    dueDate = dueDate.substr(0, 10);
  }
  var hasDueDate = Utils.isDefined(dueDate) && !Utils.isEmptyString(dueDate) && dueDate > minDateAnsi;
  var dueDateKind = "none";
  if (hasDueDate) {
    if (dueDate < today) dueDateKind = "overdue";
    else if (dueDate === today) dueDateKind = "today";
    else if (dueDate === tomorrow) dueDateKind = "tomorrow";
  }
  items[i].dueDateKind = dueDateKind;

  var priority;
  var priorityToggle;
  if (Utils.isCoreMode()) {
    priority = items[i].priorityCore;
    priorityToggle = "DomTaskPriority";
  } else {
    priority = items[i].priority;
    priorityToggle = "DomABC";
  }

  var isOverdue = (dueDateKind === "overdue");

  if (isLumina) {
    // Lumina pill: "Overdue" override when applicable, otherwise "<Priority> A/B/C".
    items[i].priorityUIText = isOverdue
      ? overdueText
      : (priorityLabel + " " + Utils.getToggleText(priorityToggle, priority));
    items[i].priorityBadgeType = isOverdue ? "error" : (priorityToBadgeType[priority] || "default");
  } else {
    // Legacy: plain toggle value only — the legacy UI renders its own "Prio" label column
    // and has no overdue override; priorityBadgeType is not bound by legacy UI, left unset.
    items[i].priorityUIText = Utils.getToggleText(priorityToggle, priority);
  }
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////


}
