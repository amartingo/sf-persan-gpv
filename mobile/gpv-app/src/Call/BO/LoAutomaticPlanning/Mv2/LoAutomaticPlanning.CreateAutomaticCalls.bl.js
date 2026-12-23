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
 * @function createAutomaticCalls
 * @this LoAutomaticPlanning
 * @kind listobject
 * @async
 * @namespace CORE
 * @param {String} currentWeekStartDate
 * @param {String} responsiblePKey
 * @param {Object} overviewList
 * @param {Object} completedAutomaticCallList
 * @param {Object} locationsList
 * @returns allfinished
 * @description Creates visits out of automatic call planning data/setup
 */
function createAutomaticCalls(currentWeekStartDate, responsiblePKey, overviewList, completedAutomaticCallList, locationsList){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var MINUTES_PER_HOUR = 60;

var functions = [];
var seqence_arguments = [];
var customerCallSettingList;
var customerCallSetting;
var duration;
var customerPKey;
var clbMetaPKey;
var substitutedUsrPKey;
var isSubstituted;
var isManagedCustomer;
var dateFrom;
var timeFrom;
var timeThru;
var iCreatedCallCount = 0;
var iDuplicateCount = 0;
var clbStatus = "Planned";
var currentDay;
var jsDate;
var currentWeek;
var frequency;
var startWeek;
var validWeek;
var promise;
var completedAutomaticCallList;
var d1;
var d2;
var currentWeekMondayDate;
//Check if the week is valid for call creation in all the planning modes

var updateCallSettings = function(updateCurrentWeek, customerCallSetting, completedCallAvailable){
  currentWeek = updateCurrentWeek ? Utils.getCalendarWeekISO(currentWeekMondayDate) : currentWeek;
  frequency = customerCallSetting.frequency;
  startWeek = completedCallAvailable ? 1 : customerCallSetting.startWeek;
  validWeek = (((currentWeek - startWeek) % frequency) === 0);
};

var createBoCall = function(arrayVisits) {
  var messageCollector;
  var currentVisitParams = arrayVisits[0];
  var boCall;

  var promise = BoFactory.createObjectAsync("BoCall", currentVisitParams)
  .then(function (object) {

    boCall = object;
    boCall.setObjectStatus(STATE.NEW | STATE.DIRTY);

    //validate newly created visit
    messageCollector = new MessageCollector();
    return boCall.doValidateAsync(messageCollector);
  }).then(function () {

    if (messageCollector.containsNoErrors()) {
      iCreatedCallCount++;        
      return boCall.saveAsync();
    } 
    else {
      return boCall;
    }
  });

  //remove created visit from array
  arrayVisits.shift();
  return promise;
};

Facade.startTransaction();
jsDate = Utils.convertAnsiDate2Date(currentWeekStartDate);
currentDay = jsDate.getDay() - 1;

//set day to Monday for current calendar week determination
jsDate.setDate(jsDate.getDate() - currentDay);
currentWeekMondayDate = Utils.convertFullDate2Ansi(jsDate);

var completedCallDictionary = Utils.createDictionary();
completedAutomaticCallList.getAllItems().forEach(function(item){
  completedCallDictionary.add(item.getClbMetaPKey()+item.getCustomerPKey(), item);
});

customerCallSettingList = me.getAllItems();

for (var i = 0; i < customerCallSettingList.length; i++) {
  customerCallSetting = customerCallSettingList[i];
  validWeek = false;
  customerPKey = customerCallSetting.pKey;  
  clbMetaPKey = customerCallSetting.clbMetaPKey;
  substitutedUsrPKey = customerCallSetting.substitutedUsrPKey;
  isSubstituted = customerCallSetting.substituted;
  isManagedCustomer = customerCallSetting.managed;
  timeFrom = customerCallSetting.timeOfDay;
  if(Utils.isCoreMode()){
    // In Core, VisitDurationUnit can be "Hour" — convert to minutes for setMinutes()
    var rawDuration = customerCallSetting.duration;
    var durationUnit = customerCallSetting.durationUnit;
    duration = (durationUnit === "Hour") ? rawDuration * MINUTES_PER_HOUR : rawDuration;
  } else {
    duration = customerCallSetting.duration;
  }

  var splitString = timeFrom.split(":"),
      d1 = Utils.createDateNow(),
      d2 = new Date(d1.getTime());
  d1.setHours(splitString[0], splitString[1], 0, 0);
  d2.setHours(splitString[0], splitString[1], 0, 0);
  d1.setMinutes(d1.getMinutes() + duration);
  if (d1.getFullYear() !== d2.getFullYear() ||
      d1.getMonth() !== d2.getMonth() ||
      d1.getDate() !== d2.getDate()) {
    d1.setHours(23, 59, 0, 0);
  }
  timeThru = Utils.convertTime2Ansi(d1);

  // Check selected week validity via different planning modes
  /* Start Week Planning Mode - A call will be created if the selected planning week is valid. 
     In each year, the algorithm starts with the number of the week specified in StartWeek
     Algorithm: ValidWeek = (((currentWeek - startWeek) % frequency) === 0)
        where currentWeek = Current calendar week number
              frequency = Frequency in call setting
              startWeek = Start Week in call setting
              validWeek = If the week is valid for call creation */

  if(customerCallSetting.planningMode == "StartWeek") {
    updateCallSettings(true, customerCallSetting);
  }

  /* Start Week Year Planning Mode - A call will be created if the selected planning week is valid. 
     Algorithm: ValidWeek = (((currentWeek - startWeek) % frequency) === 0)
        where currentWeek = Current week is the difference of weeks between initial year and current year
              frequency = Frequency in call setting
              startWeek = Start Week in call setting
              validWeek = If the week is valid for call creation */

  if(customerCallSetting.planningMode == "StartWeekYear") {
    /* As per ISO definitions, week 01 of a year is the week that has 4 January in it. 
    Hence the earliest possible first week will extend from Monday 29 December (previous year) to Sunday 4 January, 
    the latest possible first week extends from Monday 4 January to Sunday 10 January, 
    so we are setting initial year starting as 4th January */
    
    d1= customerCallSetting.validFrom.slice(0,4) + "-01-04";
    d1= Utils.convertAnsiDate2Date(d1);
    d2= Utils.convertAnsiDate2Date(currentWeekMondayDate);
    currentWeek = Math.round((d2 - d1) / (7 * 24 * 60 * 60 * 1000)) +1  ;
    updateCallSettings(false, customerCallSetting);
  }

  /* Last Call Planning Mode - LastCall plannig mode leads to the same system behavior like 'Start Week', only the start week differs.
     If there is a completed last call that fulfill the criteria, then start week is determined based on call completion date 
     else the system works same as of Start Week planning mode */

  var isLastCallMode;
  if(Utils.isCoreMode()){
    isLastCallMode = customerCallSetting.planningMode == "LastVisitAndFrequency";
  } else {
    isLastCallMode = customerCallSetting.planningMode == "LastCall";
  }

  if(isLastCallMode) {
    if(completedAutomaticCallList.getAllItems().length > 0) {
      if(completedCallDictionary.containsKey(clbMetaPKey+customerPKey)){
        var filteredCompletedCall = completedCallDictionary.get(clbMetaPKey+customerPKey);
        var completedDate = filteredCompletedCall.getCompletedDate();
        d2 = Utils.convertAnsiDate2Date(currentWeekMondayDate);

        /* As per ISO definitions, week 01 of a year is the week that has first Thursday of the year.
        Set last completed call day to closest thursday to find the exact week of the completed call.
        If call is completed on Jan 01 2016 which falls on a Friday it should be last week of 2015 and not the first week of 2016.
        */
        d1 = Utils.convertAnsiDate2Date(completedDate);
        currentDay = d1.getDay() + 3;
        if(d1.getDay() === 0){
          d1.setDate(d1.getDate() - currentDay);
        }
        else {
          d1.setDate((d1.getDate() + 7) - currentDay);
        }

        currentWeek = Math.round((d2 - d1) / (7 * 24 * 60 * 60 * 1000)) +1  ;
        updateCallSettings(false, customerCallSetting, true);

      }
      else {
        // if no completed call of particular template present, consider setting as of start week
        updateCallSettings(true, customerCallSetting);
      }
    }
    else {
      // if no completed call present, consider setting as of start week
      updateCallSettings(true, customerCallSetting);
    }
  }

  if(validWeek) {
    switch(customerCallSetting.dayOfWeek) {
      case "mon":
        if(customerCallSetting.getWorksOnMonday() == 0) {
          continue;
        }
        dateFrom = currentWeekMondayDate;
        break;
      case "tue":
        if(customerCallSetting.getWorksOnTuesday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,1);
        break;
      case "wed":
        if(customerCallSetting.getWorksOnWednesday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,2);
        break;
      case "thu":
        if(customerCallSetting.getWorksOnThursday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,3);
        break;
      case "fri":
        if(customerCallSetting.getWorksOnFriday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,4);
        break;
      case "sat":
        if(customerCallSetting.getWorksOnSaturday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,5);
        break;
      case "sun":
        if(customerCallSetting.getWorksOnSunday() == 0) {
          continue;
        }
        dateFrom = Utils.addDays2AnsiDate(currentWeekMondayDate,6);
        break;
    }    
    var callAvailable = overviewList.containsItem({ "bpaMainPKey": customerPKey, "responsiblePKey": isSubstituted== "1"? substitutedUsrPKey:responsiblePKey, "dateFrom":dateFrom, "clbMetaPKey": clbMetaPKey, "creationMode": 'Automatically' }, [{"fieldName": "bpaMainPKey"},{"fieldName": "responsiblePKey"},{"fieldName": "clbMetaPKey"},{"fieldName": "creationMode"}]);
    if(callAvailable === true){
      iDuplicateCount++;
      continue;
    }
    var visit = {};
    var jsonParams = [];
    jsonParams.push({
      "field" : "clbMetaPKey",
      "value" : clbMetaPKey
    });
    jsonParams.push({
      "field" : "clbStatus",
      "value" : clbStatus
    });
    jsonParams.push({
      "field" : "dateFrom",
      "value" : dateFrom
    });
    jsonParams.push({
      "field" : "dateThru",
      "value" : dateFrom
    });
    jsonParams.push({
      "field" : "timeFrom",
      "value" : timeFrom
    });
    jsonParams.push({
      "field" : "timeThru",
      "value" : timeThru
    });
    jsonParams.push({
      "field" : "bpaMainPKey",
      "value" : customerPKey
    });
    jsonParams.push({
      "field" : "fixed",
      "value" : '0'
    });
    jsonParams.push({
      "field" : "reasonCode",
      "value" : ' '
    });
    jsonParams.push({
      "field" : "responsiblePKey",
      "value" : responsiblePKey
    });
    jsonParams.push({
      "field" : "duration",
      "value" : duration
    });
    jsonParams.push({
      "field" : "creationMode",
      "value" : "Automatically"
    });
    jsonParams.push({
      "field" : "substitutedUsrPKey",
      "value" : substitutedUsrPKey
    });
    jsonParams.push({
      "field" : "isSubstituted",
      "value" : isSubstituted
    });
    jsonParams.push({
      "field" : "isManagedCustomer",
      "value" : isManagedCustomer
    });
    jsonParams.push({
      "field" : "locationsList",
      "value" : locationsList
    });
    visit.params = jsonParams;

    //push visit params to array
    seqence_arguments.push(visit);

    //push function call to array
    functions.push(createBoCall);
  }
}

var allfinished = when_sequence(functions, seqence_arguments)
.then(function () {
  return Facade.commitTransactionAsync();
})
.then(function(){
  var buttonValues = {};
  buttonValues[Localization.resolve("OK")] = "ok";
  return MessageBox.displayMessage(Localization.resolve("MessageBox_Title_Notification"),"Number of duplicates detected: " + iDuplicateCount + ".<br>Total calls created: " + iCreatedCallCount + ".", buttonValues);
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return allfinished;
}
