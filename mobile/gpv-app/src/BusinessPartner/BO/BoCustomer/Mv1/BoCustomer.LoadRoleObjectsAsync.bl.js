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
 * @function loadRoleObjectsAsync
 * @this BoCustomer
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {DomText} bReload
 * @returns promise
 */
function loadRoleObjectsAsync(bReload){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var objectState = me.getObjectStatus();
var defereds = [];

if(bReload == "1" || !Utils.isDefined(me.getBoOrderRole())) {
  defereds.push(BoFactory.loadObjectByParamsAsync(BO_ORDERROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (boOrderRole) {
      me.setBoOrderRole(boOrderRole);
    }));
}
if(bReload == "1" || !Utils.isDefined(me.getBoCustomerRole())) {
  defereds.push(BoFactory.loadObjectByParamsAsync(BO_CUSTOMERROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (boCustomerRole) {
      me.setBoCustomerRole(boCustomerRole);
    }));
}
if(bReload == "1" || !Utils.isDefined(me.getBoPayerRole())) {
  defereds.push(BoFactory.loadObjectByParamsAsync(BO_PAYERROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (boPayerRole) {
      me.setBoPayerRole(boPayerRole);
    }));
}
if(bReload == "1" || !Utils.isDefined(me.getBoDeliveryRole())) {
  defereds.push(BoFactory.loadObjectByParamsAsync(BO_DELIVERYROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (boDeliveryRole) {
      me.setBoDeliveryRole(boDeliveryRole);
      me.getBoDeliveryRole().onSdoSplittingOptionChanged();
    }));
}
if(bReload == "1" || !Utils.isDefined(me.getLoBpaRole())) {
  defereds.push(BoFactory.loadListAsync(LO_BPAROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (loBpaRoleJson) {
      me.setLoBpaRole(loBpaRoleJson);
    }));
}
if(bReload == "1" || !Utils.isDefined(me.getBoStoreRole())) {
  defereds.push(BoFactory.loadObjectByParamsAsync(BO_STOREROLE, {
    params: [
      {
        field: "customerPKey",
        value: me.getPKey(),
        operator: "EQ"
      }
    ]
  }).then(
    function (boStoreRole) {
      me.setBoStoreRole(boStoreRole);
    }));
}
var promise = when.all(defereds).then(
  function(){
    //reset object status for save handling
    //(make not BoCustomer DIRTY after reloading data via tab click)
    me.setObjectStatus(objectState);

    var isNewCustomer = (me.getObjectStatus() & STATE.NEW) === STATE.NEW;

    // M2C: Determine when to reinitialize checkboxes from role BO state.
    // Core mode optimization: Only reinitialize when we actually reloaded data from database.
    //   - If bReload="1" OR role BOs weren't loaded yet, defereds[] was populated → data fetched → reinitialize.
    //   - If bReload="0" AND role BOs already exist, defereds[] is empty → no data loaded → preserve checkbox state.
    //   - NEW customers: Skip reinitialization (checkboxes remain from CreateAsync or user toggles).
    // Non-core mode: Always reinitialize (template-driven, read-only checkboxes should match DB).
    var shouldReinitialize;
    if (Utils.isCoreMode()) {
      // Core: only reinitialize when fresh data was loaded AND not a NEW customer.
      // This preserves user's unsaved checkbox toggles when switching tabs (no data loaded).
      var didLoadData = defereds.length > 0;
      shouldReinitialize = didLoadData && !isNewCustomer;
    } else {
      // Non-core: always reinitialize regardless of load state or customer status.
      // Roles are template-driven and checkboxes are read-only, so always sync with role BO state.
      shouldReinitialize = true;
    }

    if (shouldReinitialize) {
      // Initialize checkboxes from the LoBpaRole list via its getHas*Role() helpers.
      // Each helper returns "1" when the list contains a role of the matching category and
      // "0" otherwise, so the DomBool checkbox properties are set directly (no ternary needed).
      me.setDeliveryRoleChecked(me.getLoBpaRole().getHasDeliveryRole());
      me.setOrderRoleChecked(me.getLoBpaRole().getHasOrderRole());
      me.setCustomerRoleChecked(me.getLoBpaRole().getHasCustomerRole());
      me.setPayerRoleChecked(me.getLoBpaRole().getHasPayerRole());
      me.setStoreRoleChecked(me.getLoBpaRole().getHasStoreRole());
      // Broker/BillTo/Promotion have no BO or SaveAsync handling; these checkboxes are
      // read-only (see SetEARights) and only reflect whether the role is present in LoBpaRole.
      me.setBrokerRoleChecked(me.getLoBpaRole().getHasBrokerRole());
      me.setBillToRoleChecked(me.getLoBpaRole().getHasBillToRole());
      me.setPromotionRoleChecked(me.getLoBpaRole().getHasPromotionRole());

      // Restore object status after checkbox setters (which mark BO as DIRTY)
      me.setObjectStatus(objectState);
    }
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}