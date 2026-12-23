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
 * @function login
 * @this BoUser
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @returns promise
 * @description Loads Google Maps license key from system settings and sets it to application context
 */
function login(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
    var jsonQuerySysSetting = {};
    var apiKeyPromise;

    if(Utils.isDefined(RemoteCalls) && Utils.isDefined(RemoteCalls.fetchGoogleMapsAPIKeyAsync)){
      apiKeyPromise = RemoteCalls.fetchGoogleMapsAPIKeyAsync();
    }
    else{
      AppLog.error("RemoteCalls.fetchGoogleMapsAPIKeyAsync does not exist on this framework version");
      apiKeyPromise = Promise.resolve(undefined);
    }

    var promise = apiKeyPromise.then(function(apiKey){
      if(Utils.isDefined(apiKey) && !Utils.isEmptyString(apiKey)){
        ApplicationContext.setOnGroup("mapSettings", "key", apiKey);
        AppLog.info("Google Maps API key loaded from OrgVal");
      }
      else{
        if(Utils.isCoreMode()){
          AppLog.error("Not able to fetch Google API Key");
        }
        else{
          jsonQuerySysSetting.iD = "ClbGoogleMapProviderLicense";
          return BoFactory.loadObjectByParamsAsync(LU_SYSSETTINGBYID, jsonQuerySysSetting).then(
            function(luSysSettingById){
              if(Utils.isDefined(luSysSettingById) && !Utils.isEmptyString(luSysSettingById.getValue())){
                ApplicationContext.setOnGroup("mapSettings", "key", luSysSettingById.getValue());
                AppLog.info("Google Maps API key loaded from custom setting");
              }
              else{
                AppLog.error("Not able to fetch Google API Key");
              }
            }
          );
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