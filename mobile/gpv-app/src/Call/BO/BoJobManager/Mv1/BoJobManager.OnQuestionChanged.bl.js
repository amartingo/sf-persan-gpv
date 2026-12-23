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
 * @function onQuestionChanged
 * @this BoJobManager
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {Object} handlerParams
 * @param {String} jDTPKey
 * @description Handles question changes in jobManager, updating question status, assimilating questions, and evaluating questions.
 * @returns promise
 */
function onQuestionChanged(handlerParams, jDTPKey){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var promise = when.resolve();
var loQuestions = me.getLoQuestions();
var listItem;

// An answer on a parent question must re-run evaluateQuestions so its conditional children
// update their visibility live (without a full reload).
var shouldReEvaluateOnChange = function(item){
  if(Utils.isCoreMode()){
    // Core: conditional parents are limited to exactly the two runtime dataTypes the platform
    // supports as condition sources — "Toggle" (mapped from Picklist) and "NullableBoolean"
    // (mapped from Boolean). The datasource maps AssessmentIndicatorDefinition.DataType to six
    // runtime dataTypes, but "Date"/"Decimal"/"Number"/"String" parents must NOT trigger a live
    // re-evaluation. Legacy only ever produced "Toggle" for conditional parents; core additionally
    // supports Boolean, so gate on Toggle OR NullableBoolean. getManual()=="0" keeps this to
    // predefined (non-manual) questions.
    return (item.getDataType() === "Toggle" || item.getDataType() === "NullableBoolean") && item.getManual() == "0";
  } else {
    return item.getDataType() === "Toggle" && item.getManual() == "0";
  }
};

if(Utils.isEmptyString(handlerParams)){
  //workaround: since buttons are not triggering event handler
  loQuestions.suspendListRefresh();
  listItem = loQuestions.getItemByPKey(jDTPKey);

  if(Utils.startsWith(listItem.getPKey(), 'Local___xxx')) {
    me.assimilateQuestion(listItem);
  } else {
    listItem.setDone("1");
  }

  loQuestions.resumeListRefresh(true);
  if(shouldReEvaluateOnChange(listItem)){
    me.evaluateQuestions(loQuestions.getItems(), listItem.getJobDefListPKey());
    loQuestions.setEARights(false);
  }
}
else{
  var columnName;
  var value;
  var oldValue;

  for (var i = 0; i < handlerParams.modified.length; i++){
    columnName = handlerParams.modified[i];
    value = handlerParams.newValues[columnName];
    oldValue = handlerParams.oldValues[columnName];
    listItem = handlerParams.listItem;

    if (value !== oldValue){
      if (columnName == "value"){
        if(listItem.getDataType() === "Date") {
          var chosenDate = listItem.getValue();
          if(chosenDate === " " || chosenDate === null){
            chosenDate = Utils.getMinDate();
          }
          if(!(listItem.getMinValue() <= (chosenDate).slice(0,10) && listItem.getMaxValue() >= (chosenDate).slice(0,10))){
            listItem.setValue(oldValue);
            var messageCollector = new MessageCollector();
            var minDatePolicy = listItem.getMinDatePolicy();
            var maxDatePolicy = listItem.getMaxDatePolicy();
            var messageId = " ";
            if(minDatePolicy === "Today" && maxDatePolicy === "Today"){
              messageId = "CasClbDateMustBeTodayDatePolicy";
            } else if (minDatePolicy === "Today" && maxDatePolicy !== "NextYear"){
              messageId = "CasClbDateMustBeOnOrAfterTodayDatePolicy";
            } else if (maxDatePolicy === "Today"){
              messageId = "CasClbDateMustBeOnOrBeforeTodayDatePolicy";
            } else {
              messageId = "CasClbDateMustBeInBetweenMinAndMaxDatePolicy";
            }
            var newError = {
              "level": "error",
              "objectClass" : "BoCall",
              "messageID" : messageId,
              "messageParams" : {
                "minValue" : listItem.getMinValue(),
                "maxValue" : listItem.getMaxValue()
              }
            };
            messageCollector.add(newError);
            var buttonValues = {};
            var messages = messageCollector.getMessages().join("<br>");
            buttonValues[Localization.resolve("OK")] = "ok";
            promise = MessageBox.displayMessage(Localization.resolve("MessageBox_Title_Validation"), messages, buttonValues);
          }
          if(listItem.getValue() === " " || listItem.getValue() === null){
            listItem.setValue(Utils.getMinDate());
          }
        }
        if(Utils.isCoreMode()){
          // Core: a Boolean question renders as a tri-state NullableBoolean control. Clearing it
          // writes JS null into the String-typed "value" field (DomVariant), which implicitVal-
          // idate rejects on save with "The value 'null' of type 'object' is not valid for
          // 'value' of type String". Coalesce the cleared state back to the field's own empty
          // representation (" ", the DomVariant default) — the same restoration the Date branch
          // above performs with getMinDate(). No load/save mapping is needed: the Core load SQL
          // already COALESCEs null and SaveAsync coalesces empty->"false" before writing the
          // typed boolean column. Legacy mode never produces this state (Boolean questions render
          // as Toggle there, and "value" maps to a real string column), so there is no else branch.
          if(listItem.getDataType() === "NullableBoolean" && (listItem.getValue() === null || listItem.getValue() === undefined)){
            listItem.setValue(" ");
          }
        }
        if(Utils.isCoreMode()){
          // a Picklist renders as the "Toggle" runtime dataType. Selecting the blank
          // picklist entry writes " " (the DomVariant empty representation) into value; treat that
          // as un-answering so SaveCoreQuestions' done=="0" path DELETEs the backing
          // RetailVisitKpi (+ child AIV). Utils.isEmptyString(" ") is true and also covers ""/null.
          // Date was already coalesced to getMinDate() above (never blank here) and NullableBoolean
          // is deliberately excluded by gating on "Toggle", so neither dataType regresses.
          if(listItem.getDataType() === "Toggle" && Utils.isEmptyString(listItem.getValue())){
            listItem.setDone("0");
          } else {
            listItem.setDone("1");
          }
        } else {
          listItem.setDone("1");
        }
        if(shouldReEvaluateOnChange(listItem)){
          me.evaluateQuestions(loQuestions.getItems(), listItem.getJobDefListPKey());
          loQuestions.setEARights(false);
        }
        break;
      }

      if(columnName == "done"){

        if(listItem.getDone() === "2"){
          loQuestions.suspendListRefresh();
          listItem.setDone("0");
          loQuestions.resumeListRefresh(true);
          if(shouldReEvaluateOnChange(listItem)){
            me.evaluateQuestions(loQuestions.getItems(), listItem.getJobDefListPKey());
            loQuestions.setEARights(false);
          }
          break;
        }

        if(listItem.getDone() == "1"){
          if(Utils.startsWith(listItem.getPKey(), 'Local___xxx')){
            me.assimilateQuestion(listItem);
          }
          if(shouldReEvaluateOnChange(listItem)){
            me.evaluateQuestions(loQuestions.getItems(), listItem.getJobDefListPKey());
            loQuestions.setEARights(false);
          }
          break;
        }
      }

    }
  }
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}