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
 * @function saveAsync
 * @this BoCustomer
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @returns promise
 */
function saveAsync(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
/***********************************************************************************************
*  2 CGCloud tables / 1 onPrem table                                                              *
*                                                                                              *
*  CGCloud:    -2 objects have to be stored (Account__c / Account_Extension__c)                   *
*  onPrem:  -Only one table for customer                                                       *
************************************************************************************************/
var promise;
var deferreds = [];

//Flag used to decide if  roles must be saved or not
//For records already saved on DB no need to save the roles because roles are read only
var isCustomerPersistedDirty = me.getObjectStatus() === (STATE.PERSISTED | STATE.DIRTY);

if (!Utils.isDefined(me.getDateClosure())) {
  me.setDateClosure(Utils.getMinDateTime());
}

//create operating hour if needed and not yet available
var operatingHourPromise = when.resolve();
if ((!Utils.isDefined(me.getOperatingHoursId()) || Utils.isEmptyString(me.getOperatingHoursId())) && 
    ( Utils.isDefined(me.getLoOpenHours()) && me.getLoOpenHours().getAllItems().length > 0)) {
  operatingHourPromise = BoFactory.createObjectAsync(BO_OPERATINGHOUR, {}).then(
    function (boOperatingHour) {
      boOperatingHour.setName(me.getName());
      me.setOperatingHoursId(boOperatingHour.getPKey());
      me.setBoOperatingHour(boOperatingHour);
      return me.getBoOperatingHour().saveAsync();
    });
}
promise = operatingHourPromise.then(
  function () {
    return BoFactory.createObjectAsync("BoSfHelper", {});
  }).then(function (helper) {
  if (Utils.isCoreMode()) {
    // Core: Account external-id lookup column is the standard Account.AccountNumber.
    deferreds.push(helper.saveTrackedObject(me, [{name: "id", dsColumn: "AccountNumber", value: me.getCustomerId() }]));
    // Core: classification / match code fields moved from the legacy Account_Extension__c
    // custom object to the standard AccountInternalOrgUnit entity (see DsBoCustomer_sf).
    // Fields hidden for core in BoCustomer.SetEARights (companyType, orgLevel, phase, state)
    // have no core equivalent and are intentionally omitted from the save mapping.
    // dateClosure is saved to Account.EndDate by the saveTrackedObject call above via the DS.
    var coreMapping = {
      "matchcode": "BusinessPartnerMatchCode",
      "priority": "Priority",
      "classOfTrade": "TradeClass",
      "salesRelevant": "IsSalesRelevant",
      "accountExtensionId": "Id",
      "pKey": "AccountId",
      "accountDi": "IsProdtAvlCondDetected",
      "accountOi": "IsOutofStockDetected"
    };

    // InternalOrganizationUnitId is a required FK on AccountInternalOrgUnit (core replacement
    // for the legacy Account_Extension__c). It is not modelled as a BO property, so inject it
    // via the additionalMappings array on INSERT only — the FK is not updatable.
    // Source: the current user's internalOrgUnitId (BoUser.internalOrgUnitId maps to
    // InternalOrganizationUnit.Id in DsBoUser_sf). BoUserSales.salesOrg is a session code
    // macro ('#SalesOrg#') and resolves to the org name, not the Id — do not use it here.
    var accountInternalOrgUnitExtras = [];
    if ((me.getObjectStatus() & STATE.NEW) > 0) {
      accountInternalOrgUnitExtras.push({
        name: "sf_internalOrganizationUnitId",
        dsColumn: "InternalOrganizationUnitId",
        value: ApplicationContext.get('user').getInternalOrgUnitId()
      });
    }

    deferreds.push(helper.saveTrackedObjectWithMapping(me, {
      tableName: "AccountInternalOrgUnit",
      idColumn: "Id",
      idProperty: "accountExtensionId",
      columnMapping: coreMapping
    }, accountInternalOrgUnitExtras));
  } else {
    // Store Account
    deferreds.push(helper.saveTrackedObject(me, [{name: "id", dsColumn: "Account_Number__c", value: me.getCustomerId() }]));
    var mapping = {
      "matchcode": "Match_Code__c",
      "priority": "Priority__c",
      "classOfTrade": "Class_Of_Trade__c",
      "companyType": "Company_Type__c",
      "orgLevel": "Org_Level__c",
      "phase": "Phase__c",
      "salesRelevant": "Sales_Relevant__c",
      "state": "State__c",
      "dateClosure": "Date_Closure__c",
      "accountExtensionId": "Id",
      "pKey": "Account__c",
      "accountDi": "Distribution_Issue__c",
      "accountOi": "OOS_Issue__c",
    };
    // Store Account_Extension__c
    deferreds.push(helper.saveTrackedObjectWithMapping(me, {
      tableName: "Account_Extension__c",
      idColumn: "Id",
      idProperty: "accountExtensionId",
      columnMapping: mapping,
    }, []));
  }
  return when.all(deferreds);
});


promise = promise.then(
  function () {
    var account_extension_id = "";
    account_extension_id = me.getAccountExtensionId();
    
    // Save BpaSales (legacy only -- Bpa_Sales__c is not present in core)
    if(!Utils.isCoreMode() && Utils.isDefined(me.getBoBpaSales())) {
      me.getBoBpaSales().setPKey(account_extension_id);
      deferreds.push(me.getBoBpaSales().saveAsync());
    }  
    //Save LoContactPartner
    if(Utils.isDefined(me.getLoContactPartner())) {
      deferreds.push(me.getLoContactPartner().saveAsync());
    }
    /** Account Harmonization: obsolete
    //Save LoCustomerOpeningTimes
    if(Utils.isDefined(me.getLoCustomerOpeningTime())) {
      deferreds.push(me.getLoCustomerOpeningTime().saveAsync());
    }
Account Harmonization: obsolete */
    //Save LoCustomerAddress
    if(Utils.isDefined(me.getLoCustomerAddress())) {
      var items = me.getLoCustomerAddress().getAllItems();
      if (items.length > 0) {
        items[0].setPKey(me.getPKey());
      }
      deferreds.push(me.getLoCustomerAddress().saveAsync());
    }
    //Save LoCustomerPOSRelation
    if(Utils.isDefined(me.getLoCustomerPOSRelation())) {
      deferreds.push(me.getLoCustomerPOSRelation().saveAsync());
    }
    //Save LoBpaManagement
    if(Utils.isDefined(me.getLoBpaManagement())) {
      deferreds.push(me.getLoBpaManagement().saveAsync());
    }

    //Save LoListingClassification
    if(Utils.isDefined(me.getLoListingClassification())) {
      deferreds.push(me.getLoListingClassification().saveAsync());
    }

    //##################
    //### SAVE ROLES ###
    //##################
    if (Utils.isCoreMode()) {
      // Core: each role is persisted as a distinct row in the standard AccountRole entity.
      // Role, UsageType, InternalOrganizationUnitId, StartDate, EndDate are AccountRole columns
      // with no corresponding <SimpleProperty> on the role BOs — they are fanned out via
      // helper.saveTrackedObjectWithMapping additionalMappings, mirroring the AccountInternalOrgUnit
      // pattern used above for BoCustomer itself. The 5 roles differ only in the Role constant.
      var internalOrgUnitId = ApplicationContext.get('user').getInternalOrgUnitId();
      var roleStartDate = Utils.createAnsiDateToday();
      // Far-future end date so the AccountRole stays active; mirrors "valid thru" convention.
      var roleEndDate = Utils.getMaxDate();

      // Shared column mapping: pKey → AccountRole.Id, customerPKey → AccountRole.AccountId.
      var accountRoleMapping = {
        "pKey": "Id",
        "customerPKey": "AccountId"
      };

      // Build additionalMappings for the 5 INSERT-only AccountRole columns. Role value differs
      // per BO (the only per-role variable); UsageType, InternalOrganizationUnitId, StartDate,
      // EndDate are identical across all 5.
      function buildAccountRoleExtras(roleName, startDate, endDate) {
        return [
          { name: "sf_role",                       dsColumn: "Role",                       value: roleName },
          { name: "sf_usageType",                  dsColumn: "UsageType",                  value: BLConstants.Core.ACCOUNT_ROLE_USAGE_TYPE },
          { name: "sf_internalOrganizationUnitId", dsColumn: "InternalOrganizationUnitId", value: internalOrgUnitId },
          { name: "sf_startDate",                  dsColumn: "StartDate",                  value: startDate },
          { name: "sf_endDate",                    dsColumn: "EndDate",                    value: endDate }
        ];
      }

      function calculateDeactivationDates(role) {
        var endDate = Utils.addDays2AnsiDate(Utils.createAnsiDateToday(), -1);
        var currentStartDate = role.getStartDate();
        var startDate;

        if (!Utils.isEmptyString(currentStartDate) &&
            currentStartDate >= Utils.createAnsiDateToday()) {
          startDate = endDate;
        } else {
          startDate = currentStartDate;
        }

        return { startDate: startDate, endDate: endDate };
      }

      // helper from the earlier .then() block is out of scope here — instantiate a fresh one
      // for the role fan-out. This matches the pattern used for AccountInternalOrgUnit above.
      deferreds.push(BoFactory.createObjectAsync("BoSfHelper", {}).then(function (roleHelper) {
        var rolePromises = [];

        //Save BO_ORDERROLE
        var hasValidOrderRole = Utils.isDefined(me.getBoOrderRole()) && !Utils.isEmptyString(me.getBoOrderRole().getPKey());

        // Case 1: Role doesn't exist but checkbox is ON → create on-demand then save
        if (!hasValidOrderRole && me.getOrderRoleChecked() === "1") {
          rolePromises.push(
            BoFactory.createObjectAsync(BO_ORDERROLE, {
              params: [
                { "field" : "customerPKey", "value" : me.getPKey()},
                { "field" : "salesOrg", "value" : ApplicationContext.get('user').getBoUserSales().getSalesOrg()}
              ]
            }).then(function(newRole) {
              me.setBoOrderRole(newRole);
              // Add corresponding LoBpaRole item for UI consistency (if not already present)
              if (me.getLoBpaRole().getItemsByParam({"category": "order"}).length === 0) {
                var liRole = me.getLoBpaRole().addItem(me.getPKey(), PKey.next(), "order");
                newRole.setBpaRolePKey(liRole.getPKey());
                liRole.setObjectStatus(STATE.NEW); // UI-only marker, not persisted
              }
              // Now save the newly created role (objectStatus STATE.NEW ensures INSERT)
              newRole.setCustomerPKey(me.getPKey());
              newRole.setObjectStatus(STATE.NEW);
              return roleHelper.saveTrackedObjectWithMapping(newRole, {
                tableName: "AccountRole",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: Utils.clone(accountRoleMapping)
              }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_ORDERING, roleStartDate, roleEndDate));
            })
          );
        }
        // Case 2: Role exists and checkbox is OFF → deactivate
        else if (hasValidOrderRole && me.getOrderRoleChecked() === "0") {
          var orderRole = me.getBoOrderRole();
          orderRole.setCustomerPKey(me.getPKey());
          orderRole.setObjectStatus(STATE.PERSISTED | STATE.DIRTY);

          // M2C: Fix for same-day toggle-off validation error.
          // If startDate is today or in the future, we must update it to yesterday to satisfy
          // StartDate <= EndDate validation. Otherwise preserve the historical startDate.
          var orderRoleDates = calculateDeactivationDates(orderRole);

          rolePromises.push(
            roleHelper.saveTrackedObjectWithMapping(orderRole, {
              tableName: "AccountRole",
              idColumn: "Id",
              idProperty: "pKey",
              columnMapping: Utils.clone(accountRoleMapping)
            }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_ORDERING, orderRoleDates.startDate, orderRoleDates.endDate))
          );
        }
        // Case 3: No action needed (checkbox matches current state)
        //Save BO_CUSTOMERROLE
        var hasValidCustomerRole = Utils.isDefined(me.getBoCustomerRole()) && !Utils.isEmptyString(me.getBoCustomerRole().getPKey());

        // Case 1: Role doesn't exist but checkbox is ON → create on-demand then save
        if (!hasValidCustomerRole && me.getCustomerRoleChecked() === "1") {
          rolePromises.push(
            BoFactory.createObjectAsync(BO_CUSTOMERROLE, {
              params: [
                { "field" : "customerPKey", "value" : me.getPKey()},
                { "field" : "customerNumber", "value" : 0},
                { "field" : "salesOrg", "value" : ApplicationContext.get('user').getBoUserSales().getSalesOrg()}
              ]
            }).then(function(newRole) {
              newRole.setPriceType("");
              newRole.setPriceListType("");
              me.setBoCustomerRole(newRole);
              // Add corresponding LoBpaRole item for UI consistency (if not already present)
              if (me.getLoBpaRole().getItemsByParam({"category": "customer"}).length === 0) {
                var liRole = me.getLoBpaRole().addItem(me.getPKey(), PKey.next(), "customer");
                newRole.setBpaRolePKey(liRole.getPKey());
                liRole.setObjectStatus(STATE.NEW); // UI-only marker, not persisted
              }
              // Now save the newly created role (objectStatus STATE.NEW ensures INSERT)
              newRole.setCustomerPKey(me.getPKey());
              newRole.setObjectStatus(STATE.NEW);
              return roleHelper.saveTrackedObjectWithMapping(newRole, {
                tableName: "AccountRole",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: Utils.clone(accountRoleMapping)
              }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_PLANNING, roleStartDate, roleEndDate));
            })
          );
        }
        // Case 2: Role exists and checkbox is OFF → deactivate
        else if (hasValidCustomerRole && me.getCustomerRoleChecked() === "0") {
          var customerRole = me.getBoCustomerRole();
          customerRole.setCustomerPKey(me.getPKey());
          customerRole.setObjectStatus(STATE.PERSISTED | STATE.DIRTY);

          var customerRoleDates = calculateDeactivationDates(customerRole);

          rolePromises.push(
            roleHelper.saveTrackedObjectWithMapping(customerRole, {
              tableName: "AccountRole",
              idColumn: "Id",
              idProperty: "pKey",
              columnMapping: Utils.clone(accountRoleMapping)
            }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_PLANNING, customerRoleDates.startDate, customerRoleDates.endDate))
          );
        }
        // Case 3: No action needed (checkbox matches current state)
        //Save BO_PAYERROLE
        var hasValidPayerRole = Utils.isDefined(me.getBoPayerRole()) && !Utils.isEmptyString(me.getBoPayerRole().getPKey());

        // Case 1: Role doesn't exist but checkbox is ON → create on-demand then save
        if (!hasValidPayerRole && me.getPayerRoleChecked() === "1") {
          rolePromises.push(
            BoFactory.createObjectAsync(BO_PAYERROLE, {
              params: [
                { "field" : "customerPKey", "value" : me.getPKey()},
                { "field" : "salesOrg", "value" : ApplicationContext.get('user').getBoUserSales().getSalesOrg()}
              ]
            }).then(function(newRole) {
              me.setBoPayerRole(newRole);
              // Add corresponding LoBpaRole item for UI consistency (if not already present)
              if (me.getLoBpaRole().getItemsByParam({"category": "payer"}).length === 0) {
                var liRole = me.getLoBpaRole().addItem(me.getPKey(), PKey.next(), "payer");
                newRole.setBpaRolePKey(liRole.getPKey());
                liRole.setObjectStatus(STATE.NEW); // UI-only marker, not persisted
              }
              // Now save the newly created role (objectStatus STATE.NEW ensures INSERT)
              newRole.setCustomerPKey(me.getPKey());
              newRole.setObjectStatus(STATE.NEW);
              return roleHelper.saveTrackedObjectWithMapping(newRole, {
                tableName: "AccountRole",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: Utils.clone(accountRoleMapping)
              }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_PAYER, roleStartDate, roleEndDate));
            })
          );
        }
        // Case 2: Role exists and checkbox is OFF → deactivate
        else if (hasValidPayerRole && me.getPayerRoleChecked() === "0") {
          var payerRole = me.getBoPayerRole();
          payerRole.setCustomerPKey(me.getPKey());
          payerRole.setObjectStatus(STATE.PERSISTED | STATE.DIRTY);

          var payerRoleDates = calculateDeactivationDates(payerRole);

          rolePromises.push(
            roleHelper.saveTrackedObjectWithMapping(payerRole, {
              tableName: "AccountRole",
              idColumn: "Id",
              idProperty: "pKey",
              columnMapping: Utils.clone(accountRoleMapping)
            }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_PAYER, payerRoleDates.startDate, payerRoleDates.endDate))
          );
        }
        // Case 3: No action needed (checkbox matches current state)
        //Save BO_DELIVERYROLE
        var hasValidDeliveryRole = Utils.isDefined(me.getBoDeliveryRole()) && !Utils.isEmptyString(me.getBoDeliveryRole().getPKey());

        // Case 1: Role doesn't exist but checkbox is ON → create on-demand then save
        if (!hasValidDeliveryRole && me.getDeliveryRoleChecked() === "1") {
          rolePromises.push(
            BoFactory.createObjectAsync(BO_DELIVERYROLE, {
              params: [
                { "field" : "customerPKey", "value" : me.getPKey()},
                { "field" : "salesOrg", "value" : ApplicationContext.get('user').getBoUserSales().getSalesOrg()}
              ]
            }).then(function(newRole) {
              me.setBoDeliveryRole(newRole);
              // Add corresponding LoBpaRole item for UI consistency (if not already present)
              if (me.getLoBpaRole().getItemsByParam({"category": "deliveryrecipient"}).length === 0) {
                var liRole = me.getLoBpaRole().addItem(me.getPKey(), PKey.next(), "deliveryrecipient");
                newRole.setBpaRolePKey(liRole.getPKey());
                liRole.setObjectStatus(STATE.NEW); // UI-only marker, not persisted
              }
              // Now save the newly created role (objectStatus STATE.NEW ensures INSERT)
              newRole.setCustomerPKey(me.getPKey());
              newRole.setObjectStatus(STATE.NEW);
              return roleHelper.saveTrackedObjectWithMapping(newRole, {
                tableName: "AccountRole",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: Utils.clone(accountRoleMapping)
              }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_DELIVERY, roleStartDate, roleEndDate));
            })
          );
        }
        // Case 2: Role exists and checkbox is OFF → deactivate
        else if (hasValidDeliveryRole && me.getDeliveryRoleChecked() === "0") {
          var deliveryRole = me.getBoDeliveryRole();
          deliveryRole.setCustomerPKey(me.getPKey());
          deliveryRole.setObjectStatus(STATE.PERSISTED | STATE.DIRTY);

          var deliveryRoleDates = calculateDeactivationDates(deliveryRole);

          rolePromises.push(
            roleHelper.saveTrackedObjectWithMapping(deliveryRole, {
              tableName: "AccountRole",
              idColumn: "Id",
              idProperty: "pKey",
              columnMapping: Utils.clone(accountRoleMapping)
            }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_DELIVERY, deliveryRoleDates.startDate, deliveryRoleDates.endDate))
          );
        }
        // Case 3: No action needed (checkbox matches current state)
        //Save BO_STOREROLE
        var hasValidStoreRole = Utils.isDefined(me.getBoStoreRole()) && !Utils.isEmptyString(me.getBoStoreRole().getPKey());

        // Case 1: Role doesn't exist but checkbox is ON → create on-demand then save
        if (!hasValidStoreRole && me.getStoreRoleChecked() === "1") {
          rolePromises.push(
            BoFactory.createObjectAsync(BO_STOREROLE, {
              params: [
                { "field" : "customerPKey", "value" : me.getPKey()},
                { "field" : "salesOrg", "value" : ApplicationContext.get('user').getBoUserSales().getSalesOrg()}
              ]
            }).then(function(newRole) {
              me.setBoStoreRole(newRole);
              // Add corresponding LoBpaRole item for UI consistency (if not already present)
              if (me.getLoBpaRole().getItemsByParam({"category": "store"}).length === 0) {
                var liRole = me.getLoBpaRole().addItem(me.getPKey(), PKey.next(), "store");
                newRole.setBpaRolePKey(liRole.getPKey());
                liRole.setObjectStatus(STATE.NEW); // UI-only marker, not persisted
              }
              // Now save the newly created role (objectStatus STATE.NEW ensures INSERT)
              newRole.setCustomerPKey(me.getPKey());
              newRole.setObjectStatus(STATE.NEW);
              return roleHelper.saveTrackedObjectWithMapping(newRole, {
                tableName: "AccountRole",
                idColumn: "Id",
                idProperty: "pKey",
                columnMapping: Utils.clone(accountRoleMapping)
              }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_STORE, roleStartDate, roleEndDate));
            })
          );
        }
        // Case 2: Role exists and checkbox is OFF → deactivate
        else if (hasValidStoreRole && me.getStoreRoleChecked() === "0") {
          var storeRole = me.getBoStoreRole();
          storeRole.setCustomerPKey(me.getPKey());
          storeRole.setObjectStatus(STATE.PERSISTED | STATE.DIRTY);

          var storeRoleDates = calculateDeactivationDates(storeRole);

          rolePromises.push(
            roleHelper.saveTrackedObjectWithMapping(storeRole, {
              tableName: "AccountRole",
              idColumn: "Id",
              idProperty: "pKey",
              columnMapping: Utils.clone(accountRoleMapping)
            }, buildAccountRoleExtras(BLConstants.Core.ACCOUNT_ROLE_STORE, storeRoleDates.startDate, storeRoleDates.endDate))
          );
        }
        // Case 3: No action needed (checkbox matches current state)

        return when.all(rolePromises);
      }));
    } else {
      //Save BO_ORDERROLE
      if(Utils.isDefined(me.getBoOrderRole()) && !isCustomerPersistedDirty) {
        me.getBoOrderRole().setPKey(account_extension_id);
        me.getBoOrderRole().setCustomerPKey(me.getPKey());
        deferreds.push(me.getBoOrderRole().saveAsync());
      }
      //Save BO_CUSTOMERROLE
      if(Utils.isDefined(me.getBoCustomerRole()) && !isCustomerPersistedDirty) {
        me.getBoCustomerRole().setPKey(account_extension_id);
        me.getBoCustomerRole().setCustomerPKey(me.getPKey());
        deferreds.push(me.getBoCustomerRole().saveAsync());
      }
      //Save BO_PAYERROLE
      if(Utils.isDefined(me.getBoPayerRole()) && !isCustomerPersistedDirty) {
        me.getBoPayerRole().setPKey(account_extension_id);
        me.getBoPayerRole().setCustomerPKey(me.getPKey());
        deferreds.push(me.getBoPayerRole().saveAsync());
      }
      //Save BO_DELIVERYROLE
      if(Utils.isDefined(me.getBoDeliveryRole()) && !isCustomerPersistedDirty) {
        me.getBoDeliveryRole().setPKey(account_extension_id);
        me.getBoDeliveryRole().setCustomerPKey(me.getPKey());
        deferreds.push(me.getBoDeliveryRole().saveAsync());
      }
      //Save BO_STOREROLE
      if(Utils.isDefined(me.getBoStoreRole()) && !isCustomerPersistedDirty) {
        me.getBoStoreRole().setPKey(account_extension_id);
        me.getBoStoreRole().setCustomerPKey(me.getPKey());
        deferreds.push(me.getBoStoreRole().saveAsync());
      }
    }
    //Save LO_BpaRole
    // Core: LoBpaRole rows seeded in BoCustomer.CreateAsync are UI-only (drive Roles-tab visibility).
    // Persistence happens via each role BO's own DS into AccountRole. Saving the LoBpaRole list here
    // would double-INSERT into AccountRole (DsLoBpaRole has editableEntity="AccountRole") and yield
    // SF DUPLICATE_VALUE errors. Gate to legacy-only.
    if (!Utils.isCoreMode()) {
      if(Utils.isDefined(me.getLoBpaRole()) && !isCustomerPersistedDirty) {
        var itemsLoBpaRole = me.getLoBpaRole().getAllItems();
        if (itemsLoBpaRole.length > 0) {
          itemsLoBpaRole[0].setPKey(account_extension_id);
        }
        deferreds.push(me.getLoBpaRole().saveAsync());
      }
    }


    //Update and Save Time Slots
    if( Utils.isDefined(me.getLoOpenHours()) && me.getLoOpenHours().getAllItems().length > 0){
      var timeSlots = me.getLoOpenHours().getAllItems();
      var timeSlotItem;

      //set operating hour id if there exist timeslots without operating hour id
      for(var i = 0; i < timeSlots.length; i++){

        timeSlotItem = timeSlots[i];

        if(Utils.isEmptyString(timeSlotItem.getOperatingHoursId())){
          timeSlotItem.setOperatingHoursId(me.getOperatingHoursId());  
        }

      }
      deferreds.push(me.getLoOpenHours().saveAsync());
    }


    //Reset object status for all to prevent multiple saves
    me.traverse(function(node){
      node.setObjectStatus(STATE.PERSISTED);
      if(node.isList) {
        node.getAllItems().forEach(function(item){
          item.setObjectStatus(STATE.PERSISTED);
        });
      }
    },function (a, b, c){});

    return when.all(deferreds);
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
