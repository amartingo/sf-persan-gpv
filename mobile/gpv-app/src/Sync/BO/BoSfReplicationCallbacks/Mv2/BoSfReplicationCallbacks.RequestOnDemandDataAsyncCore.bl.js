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
 * the name of the contract file. The filename format is "@this . @function .bl.js".
 * For example, LoVisit.BeforeLoadAsync.bl.js
 * -> function: Name of the businessLogic function.
 * -> this: The LO, BO, or LU object that this function belongs to (and it is part of the filename).
 * -> kind: Type of object this function belongs to. Most common value is "businessobject".
 * -> async: If declared as async then the function should return a promise.
 * -> param: List of parameters the function accepts. Make sure the parameters match the function signature.
 * -> module: Use CORE or CUSTOM. If you are a Salesforce client or an implementation partner, always use CUSTOM to enable a seamless release upgrade.
 * -> maxRuntime: Maximum time this function is allowed to run, takes integer value in ms. If the max time is exceeded, error is logged.
 * -> returns: Type and variable name in which the return value is stored.
 * @function requestOnDemandDataAsyncCore
 * @this BoSfReplicationCallbacks
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {Object} syncContext
 * @returns promise
 * @description Core data model implementation for NFT (Named Fetch Tree) requests.
 *   All data not synchronized via TO (Tracked Object) is loaded here.
 *   This function uses the sfc-prefixed NFT names deployed for Core mode.
 */
function requestOnDemandDataAsyncCore(syncContext){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    var idsOfCustomersWithCallsForSync = [];
    var idsOfManagedCustomersFromSubstitution = [];
    var idsOfCallsToday = [];
    var userId = Facade.getSfUserId();
    var sqlBulkJsonArray = [];
    var request = new BatchNftRequest();
    var runningInDSDMode = false;

    var loadIdsOfCustomersWithCallsForSync = function (result) {
      idsOfCustomersWithCallsForSync = me.removeLocalIDs(me.getPropertyValuesFromArray(result.CustomersWithCallsForSync, "AccountID"));
      idsOfCallsToday = me.removeLocalIDs(me.getPropertyValuesFromArray(result.CustomersWithCallsForSync, "Id"));
    };

    var loadIdsOfManagedCustomersFromSubstitution = function (result) {
      idsOfManagedCustomersFromSubstitution = me.removeLocalIDs(me.getPropertyValuesFromArray(result.ManagedCustomersFromSubstitution, "AccountID"));
    };

    var loadCallData = function (result) {
      if(idsOfCallsToday.length + idsOfCustomersWithCallsForSync.length + idsOfManagedCustomersFromSubstitution.length > 0) {
        return me.addCallNftsToRequest(request,  idsOfCustomersWithCallsForSync.concat(idsOfManagedCustomersFromSubstitution));
      }
      return when.resolve();
    };

    var loadCustomerTaskAttachments = function (result) {
      var idsOfCustomerTaskAttachments = me.removeLocalIDs(me.getPropertyValuesFromArray(result.CustomerTaskAttachments, "attachmentId"));
      if(idsOfCustomerTaskAttachments.length > 0) {
        request.addRequest('sfcNFT_Attachment', idsOfCustomerTaskAttachments);
      }
    };

    var loadAttachments = function (result) {
      var parentEntityIds = me.removeLocalIDs(me.getPropertyValuesFromArray(result.ParentEntityIds, "parentId"));

      parentEntityIds = parentEntityIds.concat(me.removeLocalIDs(me.getPropertyValuesFromArray(result.ManagedCustomers, "AccountID")));
      if(parentEntityIds.length > 0) {
        request.addRequest('sfcNFT_Attachment', parentEntityIds);
      }
    };

    var loadCustomerSalesFolder = function (result) {
      var idsOfAccountSalesFolderForSync = me.removeLocalIDs(me.getPropertyValuesFromArray(result.AccountsSalesFolderForSync, "BpaMainPKey"));
      if (idsOfAccountSalesFolderForSync.length > 0) {
        request.addRequest('sfcNFT_Sales_Folder', idsOfAccountSalesFolderForSync);
      }
    };

    var loadOrgUnitSalesFolder = function (result) {
      var idsOfOrgUnitSalesFolderForSync = me.removeLocalIDs(me.getPropertyValuesFromArray(result.OrgUnitSalesFolderForSync, "OrgUnitPKey"));
      if (idsOfOrgUnitSalesFolderForSync.length > 0) {
        request.addRequest('sfcNFT_Sales_Folder', idsOfOrgUnitSalesFolderForSync);
      }
    };

    var loadTripListsOfUsers = function (result) {
      return BoFactory.loadObjectByParamsAsync(LO_TEAMOFSUPERVISOR, {
        params: [
          { field: "usrPKey", value: userId, operator: "EQ" }
        ]
      }).then(function (teamList) {
        var userIds = teamList.getAllItems();
        var idsOfUsers = me.removeLocalIDs(me.getPropertyValuesFromArray(userIds, "usrPKey"));
        if (!idsOfUsers.includes(userId))
          idsOfUsers.push(userId);
        if(idsOfUsers.length > 0) {
          request.addRequest('sfcNFT_TripList', idsOfUsers);
        }
        return when.resolve();
      });
    };

    // Core-only loader for dependent customers and trade orgs.
    // Feeds sfcNFT_Account_Header with account IDs from DependentCustomers/Account_TradeOrgs.
    // sfcNFT_Activity is the Core equivalent of the legacy NFT_Job_Definition_List line and must be
    // requested for these accounts too: addCallNftsToRequest only covers the call/substitution
    // customer set, so the dependent/trade-org accounts need their Activity data loaded here as well.
    var loadDependentCustomers = function (result) {
      var accountIds = me.removeLocalIDs(me.getPropertyValuesFromArray(result.DependentCustomers.concat(result.Account_TradeOrgs), "AccountID"));
      if (accountIds.length > 0) {
        request.addRequest('sfcNFT_Activity', accountIds);
        request.addRequest('sfcNFT_Account_Header', accountIds);
      }
    };

    // Core-only loader for parent accounts.
    // Feeds sfcNFT_Account_Header with account IDs from ParentAccounts query result.
    var loadParentAccounts = function (result) {
      var idsOfRelevantParentAccounts = me.removeLocalIDs(me.getPropertyValuesFromArray(result.ParentAccounts, "AccountId"));
      if (idsOfRelevantParentAccounts.length > 0) {
        request.addRequest('sfcNFT_Account_Header', idsOfRelevantParentAccounts);
      }
    };

    var promise = when.resolve();
    promise = me.getCurrentUserRoles().then(
      function (assignedRoles) {
        // M2C_TODO_DSD: Implement logic to check if user is in DSD mode
        // For now, we are assuming that the user is not in DSD mode
        runningInDSDMode = false;
        return me.getWorkingDays().then(
          function (workingDayRange) {
            sqlBulkJsonArray = [
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "AllAttachments",
                jsonParams: {
                  //working days are only needed in Retail case
                  //but currently there is no separation betwenn DSD and Retail so handing it over here
                  //In Retail case missing contact partner attachments will be loaded via requestCallOnDemandDataAsync
                  dateFrom : Utils.convertForDB(workingDayRange.previousDay, 'DomDate'),
                  dateThru : Utils.convertForDB(workingDayRange.nextDay, 'DomDate'),
                  cgVisitDateFrom: Utils.convertForDB(Utils.addDays2AnsiDate(Utils.createAnsiDateToday(), -7), 'DomDate'),
                  cgVisitDateThru: Utils.convertForDB(Utils.addDays2AnsiDate(Utils.createAnsiDateToday(), 14), 'DomDate'),
                  dsdMode : runningInDSDMode
                },
                uniqueReturnKey: "ParentEntityIds"
              },
              {
                // Produces result.ManagedCustomers consumed by loadAttachments above.
                // Required for Customer-page Attachments tab (supplies Account Ids as NFT_Attachment parent Ids).
                // DS query is now migrated to AccountTeamMemberPeriod (see DsBoSfReplicationCallbacks_sf.datasource.xml).
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "ManagedCustomers",
                jsonParams: {},
                uniqueReturnKey: "ManagedCustomers"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "CustomerTaskAttachments",
                jsonParams: { userId: Facade.getSfUserId() },
                uniqueReturnKey: "CustomerTaskAttachments"
              },
              {
                // Required to drive addCallNftsToRequest → ContactPartnerIds → NFT_Attachment
                // so that Contact profile pictures (SF_File) are downloaded at startup.
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "CustomersWithCallsForSync",
                jsonParams: workingDayRange,
                uniqueReturnKey: "CustomersWithCallsForSync"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "ManagedCustomersFromSubstitution",
                jsonParams: {},
                uniqueReturnKey: "ManagedCustomersFromSubstitution"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "AccountsSalesFolderForSync",
                jsonParams: { userId: Facade.getSfUserId() },
                uniqueReturnKey: "AccountsSalesFolderForSync"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "OrgUnitSalesFolderForSync",
                jsonParams: { userId: Facade.getSfUserId() },
                uniqueReturnKey: "OrgUnitSalesFolderForSync"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "DependentCustomers",
                jsonParams: {},
                uniqueReturnKey: "DependentCustomers"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "Account_TradeOrgs",
                jsonParams: {},
                uniqueReturnKey: "Account_TradeOrgs"
              },
              {
                dataSource: "DsBoSfReplicationCallbacks",
                dataSourceMethod: "ParentAccounts",
                jsonParams: {},
                uniqueReturnKey: "ParentAccounts"
              },
            ];

            return me.executeRequestsAsync(sqlBulkJsonArray).then(
              function (result) {
                var promises = [];
                loadIdsOfCustomersWithCallsForSync(result);
                loadIdsOfManagedCustomersFromSubstitution(result);
                promises.push(loadCallData(result));
                promises.push(loadTripListsOfUsers(result));
                loadCustomerTaskAttachments(result);
                loadAttachments(result);
                loadCustomerSalesFolder(result);
                loadOrgUnitSalesFolder(result);
                loadDependentCustomers(result);
                loadParentAccounts(result);

                return when.all(promises)
                .then(function () {
                  return Facade.requestBatchNftDataAndWait(request);
                });
              }
            );
          });
      }
    );

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
