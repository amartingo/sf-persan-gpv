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
 * @function setAgentContext
 * @description Updates an already-open Agentforce window with the account of the visit just opened.
 * @this BoStoreCockpitHelper
 * @kind businessobject
 * @async
 * @namespace CORE
 * @param {String} objectName
 * @param {String} recordId
 * @param {String} accountName
 * @returns promise
 */
function setAgentContext(objectName, recordId, accountName){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    var promise = when.resolve();

    // On phone the Agentforce panel covers the whole screen and is closed before another visit can be opened, so there is no open panel to update.
    if (!Utils.isPhone()) {
      promise = when.resolve().then(function () {
        return Facade.isAgentforceAvailable();
      }).then(function (isAvailable) {
        if (!isAvailable) {
          return;
        }

        var payload = {
          objectApiName: objectName,
          attributes: {
            recordId: recordId,
          },
          additionalAttributes: [
            {
              name: "accountName",
              type: "Text",
              value: accountName,
            },
          ],
        };

        AppLog.info(
          "Setting Agentforce context for object: '" +
            objectName +
            "' and recordId: '" +
            recordId +
            "' with payload: " +
            JSON.stringify(payload)
        );

        return Facade.setAgentContextAsync(payload);
      }).catch(function (error) {
        var errorDetail = "";
        if (error) {
          if (error.message) {
            errorDetail = error.message;
          } else if (error.error) {
            errorDetail = error.error;
          } else {
            errorDetail = JSON.stringify(error);
          }
        }
        AppLog.error(
          "Failed to set Agentforce context for object: '" +
            objectName +
            "' and recordId: '" +
            recordId +
            "': " +
            errorDetail
        );
      });
    }

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
