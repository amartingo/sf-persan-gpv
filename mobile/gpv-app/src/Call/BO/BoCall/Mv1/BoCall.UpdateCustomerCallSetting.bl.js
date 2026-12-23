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
 * @function updateCustomerCallSetting
 * @this BoCall
 * @kind businessobject
 * @async
 * @namespace CORE
 * @returns promise
 * @description this function updates the customer call settings
 */
function updateCustomerCallSetting(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var jsonQuery = {}; 
jsonQuery.params = [
  {
    "field": "customerPKey",
    "operator": "EQ",
    "value": me.getBpaMainPKey()
  },
  {
    "field": "clbMetaPKey",
    "operator": "EQ",
    "value": me.getClbMetaPKey()
  }
];
var promise = BoFactory.loadListAsync("LoBpaUsrCallSettings", jsonQuery).then(
  function (object) {
    me.setLoBpaUsrCallSettings(object);
    var items = object.getAllItems();
    if(items.length >0){
      if(items[0].overdueCheck =="1"){
        if(items[0].frequency > 0){
          if(Utils.isCoreMode()){
            // Core: AccountVisitSchedulePlan has VisitInterval (numeric frequency) and VisitIntervalUnit (Days/Weeks/Months).
            // VisitIntervalUnit is a new field added to LiBpaUsrCallSetting (mapped as frequencyUnit) to read this value.
            // In legacy MP, frequency was always assumed to be weeks (freq * 7). In Core, the unit varies so we
            // calculate the overdue date based on the actual VisitIntervalUnit value. Defaults to Weeks if unset.
            var unit = items[0].frequencyUnit;
            var freq = items[0].frequency;
            if(unit === "Days"){
              items[0].setOverdueDate(Utils.addDays2AnsiDate(Utils.createDateToday(), freq));
            } else if(unit === "Months"){
              var today = Utils.createAnsiDateToday();
              var d = new Date(parseInt(today.substring(0,4)), parseInt(today.substring(5,7)) - 1 + freq, parseInt(today.substring(8,10)));
              var yyyy = d.getFullYear();
              var mm = ("0" + (d.getMonth() + 1)).slice(-2);
              var dd = ("0" + d.getDate()).slice(-2);
              items[0].setOverdueDate(yyyy + "-" + mm + "-" + dd);
            } else {
              // Default to Weeks
              items[0].setOverdueDate(Utils.addDays2AnsiDate(Utils.createDateToday(), freq * 7));
            }
          } else {
            // Legacy (MP): no VisitIntervalUnit field — frequency is always assumed to be weeks
            items[0].setOverdueDate(Utils.addDays2AnsiDate(Utils.createDateToday(), items[0].frequency * 7));
          }
        } else {
          items[0].setOverdueDate(Utils.createDateToday());
        }
      }
    }
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}