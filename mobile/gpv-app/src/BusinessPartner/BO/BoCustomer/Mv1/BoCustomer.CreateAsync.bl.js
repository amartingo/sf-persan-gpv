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
 * @function createAsync
 * @this BoCustomer
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {Object} jsonQuery
 * @returns promise
 */
function createAsync(jsonQuery){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var jParams;
var jQuery;
var user = ApplicationContext.get('user');
var userSales = user.getBoUserSales();

if (!jsonQuery){jsonQuery={'params': []};}
var pKey = PKey.next();

// Core data model: bpaMetaPKey / BoBpaMeta / LoBpaRole relation are deprecated.
// LoBpaManagement is enabled for core using AccountTeamMemberPeriod instead of Account_Manager__c.
// Match the guard used in BoCustomer.LoadAsync.bl.js so createAsync handles a missing
// bpaMetaPKey gracefully and skips deprecated entities on the core path.

//###########################
//### Customer Attributes ###
//###########################
me.setPKey(pKey);
me.setAccountExtensionId(PKey.next());
me.setCustomerId(pKey);
me.updateProperties(jsonQuery);
// OwnerId is assigned by Salesforce when the Account is persisted. Seed the non-storable local
// property so the creating user can edit roles before that server-assigned value is available.
me.setOwnerPKey(user.getPKey());
me.setDateClosure(Utils.convertAnsiDateTime2AnsiDate(Utils.getMaxDate()));

// allow editing of email
me.setEmailEditable('1');

var jsonParams = me.prepareLookupsLoadParamsFromObject(me);

var promise = Facade.loadLookupsAsync(jsonParams).then(
  function (lookups) {
    me.assignLookups(lookups);

    //###################
    //### BO_BPAMETA  ###
    //###################
    // Core: BoBpaMeta is deprecated and bpaMetaPKey is not provided by the create wizard.
    if (Utils.isCoreMode()) {
      return undefined;
    }
    return BoFactory.loadObjectByParamsAsync(BO_BPAMETA, {
      params: [
        {
          field: "pKey",
          value: me.getBpaMetaPKey(),
          operator: "EQ"
        }
      ]
    });
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoBpaMeta(object);
    }

    //####################
    //### BO_BPASALES  ###
    //####################

    // Core: BoBpaSales / LoCustomerSalesArea are deprecated under the core data model.
    if (Utils.isCoreMode()) {
      return undefined;
    }

    jParams = [];
    jQuery = {};

    // Prepare creation of BoBpaSales
    jParams.push({ "field" : "businessPartnerPKey", "value" : me.getPKey()});
    jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_BPASALES, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoBpaSales(object);
    }

    //#####################
    //### BO_ORDERROLE  ###
    //#####################

    // Core: Skip default role creation - roles are created on-demand when user toggles checkbox ON
    if (Utils.isCoreMode()) {
      return when.resolve(undefined);
    }

    jParams = [];
    jQuery = {};

    if (me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().hasRoleMetaOfId("order") == "1") {
      // Prepare creation of BoOrderRole
      jParams.push({ "field" : "customerPKey", "value" : me.getPKey()});
      jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    }
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_ORDERROLE, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoOrderRole(object);
    }

    //########################
    //### BO_CUSTOMERROLE  ###
    //########################
    
    // Core: Skip default role creation - roles are created on-demand when user toggles checkbox ON
    if (Utils.isCoreMode()) {
      return when.resolve(undefined);
    }

    jParams = [];
    jQuery = {};

    if (me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().hasRoleMetaOfId("customer") == "1") {
      // Prepare creation of BoCustomerRole
      jParams.push({ "field" : "customerPKey", "value" : me.getPKey()});
      jParams.push({ "field" : "customerNumber", "value" : 0});
      jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    }
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_CUSTOMERROLE, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoCustomerRole(object);

      // Core data model: priceType (DomConditionType) and priceListType (DomPriceListType) are legacy
      // Account_Role__c carry-overs with no AccountRole column. The domain Default initializer seeds
      // 'NotRelevant', which is NOT a configured LuSysToggleItem on core orgs, so the SelectionBox
      // widget rejects the bound value with "UI 00000103 wrong value 'NotRelevant' for toggle ...".
      // Reset to the domain Empty value ("") so the toggle treats it as a neutral, unvalidated state.
      if (Utils.isCoreMode()) {
        me.getBoCustomerRole().setPriceType("");
        me.getBoCustomerRole().setPriceListType("");
      }

    }

    //#####################
    //### BO_PAYERROLE  ###
    //#####################

    // Core: Skip default role creation - roles are created on-demand when user toggles checkbox ON
    if (Utils.isCoreMode()) {
      return when.resolve(undefined);
    }

    jParams = [];
    jQuery = {};

    if (me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().hasRoleMetaOfId("payer") == "1") {
      // Prepare creation of BoPayerRole
      jParams.push({ "field" : "customerPKey", "value" : me.getPKey()});
      jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    }
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_PAYERROLE, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoPayerRole(object);
    }

    //########################
    //### BO_DELIVERYROLE  ###
    //########################

    // Core: Skip default role creation - roles are created on-demand when user toggles checkbox ON
    if (Utils.isCoreMode()) {
      return when.resolve(undefined);
    }

    jParams = [];
    jQuery = {};

    if (me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().hasRoleMetaOfId("deliveryrecipient") == "1") {
      // Prepare creation of BoDeliveryRole
      jParams.push({ "field" : "customerPKey", "value" : me.getPKey()});
      jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    }
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_DELIVERYROLE, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoDeliveryRole(object);
    }

    //#####################
    //### BO_STOREROLE  ###
    //#####################

    // Core: Skip default role creation - roles are created on-demand when user toggles checkbox ON
    if (Utils.isCoreMode()) {
      return when.resolve(undefined);
    }

    jParams = [];
    jQuery = {};

    if (me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().hasRoleMetaOfId("store") == "1") {
      // Prepare creation of BoStoreRole
      jParams.push({ "field" : "customerPKey", "value" : me.getPKey()});
      jParams.push({ "field" : "salesOrg", "value" : userSales.getSalesOrg()});
    }
    jQuery.params = jParams;

    return BoFactory.createObjectAsync(BO_STOREROLE, jQuery);
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setBoStoreRole(object);
    }

    //######################
    //### LO_BPAADDRESS  ###
    //######################

    return BoFactory.createListAsync(LO_BPAADDRESS, {'params': []});
  })
.then(function (object) {
  me.setLoCustomerAddress(object);

  //Add Main Address
  me.getLoCustomerAddress().addItem(me.getPKey(),"1");

  //#########################
  //### LO_BpaManagement  ###
  //#########################

  // LoBpaManagement is mapped to AccountTeamMemberPeriod (Territory Management 2.0) for core and
  // to Account_Manager__c for legacy. In both modes we need the seed "main manager" row that links
  // the creating user to the new customer. LoBpaManagement.AddItem branches the picklist values and
  // populates UsageType/InternalOrganizationUnitId for core; legacy leaves them empty.
  return BoFactory.createListAsync(LO_BPAMANAGEMENT, {'params': []});
}).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setLoBpaManagement(object);
      // Add Main record (current user as primary manager / AccountTeam member). Skipping this in
      // core leaves the list empty, so SaveAsync's saveListAsync writes nothing and the new
      // customer ends up without an owning AccountTeamMemberPeriod row.
      me.getLoBpaManagement().addItem(me.getPKey(),"1");
    }

    //##########################
    //### LO_CONTACTPARTNER  ###
    //##########################

    return BoFactory.createListAsync(LO_CONTACTPARTNER, {'params': []});
  }).then(
  function (object) {
    me.setLoContactPartner(object);

    //###############################
    //### LO_CUSTOMERPOSRELATION  ###
    //###############################

    // Core: LoCustomerPOSRelation is deprecated under the core data model.
    if (Utils.isCoreMode()) {
      return undefined;
    }
    return BoFactory.createListAsync(LO_CUSTOMERPOSRELATION, {'params': []});
  }).then(
  function (object) {
    if (Utils.isDefined(object)) {
      me.setLoCustomerPOSRelation(object);
      me.get('loCustomerPOSRelation').addItemChangedEventListener(me.onPOSChanged, me, 'loCustomerPOSRelation');
    }

/** Account Harmonization: obsolete:
    ###############################
    ### LO_CUSTOMEROPENINGTIME  ###
    ###############################

    return BoFactory.createListAsync(LO_CUSTOMEROPENINGTIME, {'params': []});
  }).then(
  function (object) {
    me.setLoCustomerOpeningTime(object);
    
Account Harmonization: obsolete */
    
    //###################
    //### LO_BPAROLE  ###
    //###################

    return BoFactory.createListAsync(LO_BPAROLE, {'params': []});
  }).then(
  function (object) {
    me.setLoBpaRole(object);

    // LoBpaRole drives the Roles-tab visibility on the customer detail screen via
    // LoBpaRole.GetHas*Role.bl.js -> getHasRoleOfCategory(category). Each getter returns "1" only
    // when LoBpaRole has at least one item with the matching category. We must populate this list
    // during create so the role sections render with their default values immediately after the
    // wizard, without waiting for a save + reload round-trip.
    if (!Utils.isCoreMode()) {
      var liBpaRole;
      var loBpaRole;
      var liBpaMetaRoleMetaRel;
      var loBpaMetaRoleMetaRel = me.getBoBpaMeta().getLoBpaMetaRoleMetaRel().getAllItems();

      for (var i=0; i < loBpaMetaRoleMetaRel.length; i++) {
        liBpaMetaRoleMetaRel = loBpaMetaRoleMetaRel[i];
        liBpaRole = me.getLoBpaRole().addItem(me.getPKey(), liBpaMetaRoleMetaRel.getBpaRoleMetaPKey(), liBpaMetaRoleMetaRel.getBpaRoleMetaId());

        switch(liBpaMetaRoleMetaRel.getBpaRoleMetaId()) {
          case "order":
            me.getBoOrderRole().setBpaRolePKey(liBpaRole.getPKey());
            break;
          case "customer":
            me.getBoCustomerRole().setBpaRolePKey(liBpaRole.getPKey());
            break;
          case "deliveryrecipient":
            me.getBoDeliveryRole().setBpaRolePKey(liBpaRole.getPKey());
            break;
          case "payer":
            me.getBoPayerRole().setBpaRolePKey(liBpaRole.getPKey());
            break;
          case "store":
            me.getBoStoreRole().setBpaRolePKey(liBpaRole.getPKey());
            break;
        }
      }

    //Set object status of all items of LoBpaRole to dirty since it will be not modified via GUI
    loBpaRole = me.getLoBpaRole().getAllItems();

      for (var j=0; j < loBpaRole.length; j++) {
        loBpaRole[j].setObjectStatus(STATE.NEW | STATE.DIRTY);
      }
    }

    //###################################
    //### BpaUsrCallSetting Handling  ###
    //###################################

    // Core: LoBpaUsrCallSettings (LoUserCustomerCallSettings) is deprecated under the core data model.
    if (!Utils.isCoreMode()) {
      var dateToday = Utils.createDateNow();
      var currentDay = dateToday.getDay() - 1;
      //check if sunday and set to 7
      if (currentDay===-1){currentDay=7;}
      //set day to Monday
      dateToday.setDate(dateToday.getDate()-currentDay);

      var initialYear = dateToday.getFullYear().toString();
      var loBpaUsrCallSettings = BoFactory.instantiate("LoBpaUsrCallSettings");
      /* <!-- CW-REQUIRED: LI instantiation --> */
      var liBpaUsrCallSetting = {
        "pKey": PKey.next(),
        "customerPKey": me.getPKey(),
        "validFrom":  Utils.convertFullDate2Ansi(dateToday),
        "clbMetaPKey": ApplicationContext.get('user').getBoUserSales().getClbMetaPKey(),
        "managementType": " ",
        "initialYear": initialYear,
        "objectStatus" : STATE.NEW | STATE.DIRTY
      };

      loBpaUsrCallSettings.addListItems([liBpaUsrCallSetting]);
      me.setLoBpaUsrCallSettings(loBpaUsrCallSettings);
    }
    me.setObjectStatus(STATE.NEW | STATE.DIRTY);

    // M2C: Initialize role checkbox state for non-core mode only.
    // Non-core: Sets checkboxes to "1" for template-created roles (avoids tab-switch requirement).
    // Core: Skip initialization—checkboxes remain "0" (unchecked) until user toggles them in SaveAsync.
    // Passing "0" skips unnecessary database reloads since BOs are already attached.
    var roleInitPromise = Utils.isCoreMode() ? when.resolve() : me.loadRoleObjectsAsync("0");

    return roleInitPromise.then(function() {
      // Set base ACL: mobility relevance, email editability, deleted customer lock
      me.setEARights();
      // M2C: Set role-specific ACL: checkbox editability (Core: 5 editable, Non-core: all read-only),
      // role BO property visibility, deprecated field hiding, and trigger UI refresh.
      // This ensures correct checkbox state when creating a new customer from the roles tab.
      me.setEARights("roles");
      return me;
    });
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}