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
 * @function handleRegisterUnknownAsset
 * @this LoCallAssetOverview
 * @kind TODO_ADD_BUSINESS_OBJECT_TYPE
 * @async
 * @namespace CORE
 * @param {String} serialNumber
 * @param {Bool} assetScanned
 * @param {String} customerPKey
 * @param {String} clbMainPKey
 * @returns promise
 */
function handleRegisterUnknownAsset(serialNumber, assetScanned, customerPKey, clbMainPKey){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
var promise = when.resolve();

var deferreds = [];

//first check if item already exists
var found = false;
var items = me.getAllItems();
var itemToSelect;

for (var i = 0; i < items.length; i++) {
  if (items[i].getSerialNumber() === serialNumber) {
    found = true;
    itemToSelect = items[i];
    //Mark asset as "Scanned" and change to Asset Method to "Scanner"

    if (assetScanned.getId() == "1") {
      deferreds.push(itemToSelect.setMethod("S"));
      deferreds.push(itemToSelect.setPresence("3"));
      //Set EA Rights
      itemToSelect
        .getACL()
        .removeRight(AclObjectType.PROPERTY, "presence", AclPermission.EDIT);
    } else {
      deferreds.push(itemToSelect.setMethod("M"));
      deferreds.push(itemToSelect.setPresence("1"));
    }
    deferreds.push(itemToSelect.setPresent("1"));
    deferreds.push(itemToSelect.setHidden("0"));

    // Update Sighted date as current date
    deferreds.push(
      itemToSelect.setLatestSurveyDate(Utils.createAnsiDateTimeNow())
    );
    break;
  }
}

//if not found, create one. The creation path is the only part that differs
//between Core and legacy, so the isCoreMode branch wraps just that block —
//the find-existing loop above and the filter/selection tail below are shared.
if (!found) {
  if (Utils.isCoreMode()) {
    // Core: registering / scanning an unknown asset must persist a real Asset row
    // before the audit fan-out can write RVKPI/AIV against it.
    //
    // How MP appears to have disambiguated without an Asset link: the unknown-asset
    // survey row was saved as an orphan Asset_Audit__c with Asset__c left blank, but
    // it carried the scanned SERIAL NUMBER in Asset_Tag_Number__c. MP deferred
    // resolution to the server: the orphan row's Asset_Tag_Number__c was expected to
    // let server-side logic resolve/create the matching Asset by serial after sync.
    // This is the inferred/expected MP behavior — the managed-package Apex that would
    // perform that resolution is not in this repo and its behavior is not verified here.
    //
    // Core has no such serial->Asset resolver on-device, so the device must INSERT the
    // Asset itself (keyed by serial) so the RVKPI/audit can FK to a real Asset.Id
    // straight away. Without this, a save with no matching Asset row would have no real
    // Asset.Id to write CustomContextId against, and the Core read datasource
    // (DsLoCallAssetOverview_sfc) has no orphan/no-Asset arm (unlike the legacy MP
    // datasource's UNION branch) — so a survey without a real Asset row would be
    // invisible on reload.
    //
    // Mapping: JS-property → Asset column. Minimum field set every existing
    // Asset row populates (verified against app.db3). Product2Id intentionally
    // omitted — there's no way to pick a default product at register time;
    // org-side defaults are expected to handle it.
    var ASSET_INSERT_MAPPING = {
      pKey:                "Id",
      name:                "Name",
      accountId:           "AccountId",
      serialNumber:        "SerialNumber",
      description:         "Description",
      ownerId:             "OwnerId",
      internalOrgUnitId:   "InternalOrganizationUnitId",
      installDate:         "InstallDate",
      usageEndDate:        "UsageEndDate",
      status:              "Status"
    };
    // Canonical "indefinite" UsageEndDate used by all synced Asset rows on this
    // device (= 2099-12-31 epoch). Without this, the column defaults to
    // -8520336000 (1700-01-01 epoch sentinel) and the DS WHERE filter
    // (`UsageEndDate >= TodayAsDate OR UsageEndDate = 0`) hides the asset on
    // every reload, even though sync hasn't rejected anything.
    var ASSET_USAGE_END_DATE_INDEFINITE = "2099-12-31";
    // Tracked-object Date columns are stored as epoch on-device, and
    // putTrackedObjectInTransaction writes values as-is. A raw ANSI string lands as
    // TEXT and fails the DS InstallDate/UsageEndDate filter, so the new asset
    // disappears on re-entry until a sync. Convert the same way as BoSfHelper.SaveTrackedObjectWithMapping.
    var installDateToday = Utils.unixepochToTicks(Utils.convertForDB(Utils.createAnsiDateToday(), "DomDate"));
    var usageEndDateIndefinite = Utils.unixepochToTicks(Utils.convertForDB(ASSET_USAGE_END_DATE_INDEFINITE, "DomDate"));

    var newAssetId = PKey.next();
    // AccountId comes from the process flow as customerPKey (= ClbBO.bpaMainPKey).
    // This is the only reliable source — list items' bpaCustomerPKey is set by
    // prepareAstSurveyItem (per-item-selection) and is empty on fresh re-entry to
    // the page (cockpit → visit → track assets path). Falls back to scanning
    // existing items, then to the ' ' sentinel as a last resort.
    var visitAccountId = !Utils.isEmptyString(customerPKey) ? customerPKey : " ";
    if (visitAccountId === " ") {
      for (var k = 0; k < items.length; k++) {
        var candidate = items[k].getBpaCustomerPKey && items[k].getBpaCustomerPKey();
        if (!Utils.isEmptyString(candidate)) {
          visitAccountId = candidate;
          break;
        }
      }
    }
    var user = ApplicationContext.get("user");

    Facade.startTransaction();
    deferreds.push(Facade.putTrackedObjectInTransaction({
      name: "Asset", idAttribute: "Id", idProperty: "pKey",
      mapping: ASSET_INSERT_MAPPING, changeType: "N",
      data: {
        pKey:               newAssetId,
        name:               serialNumber,
        accountId:          visitAccountId,
        serialNumber:       serialNumber,
        description:        serialNumber,
        ownerId:            user.getPKey(),
        internalOrgUnitId:  user.getInternalOrgUnitId(),
        installDate:        installDateToday,
        usageEndDate:       usageEndDateIndefinite,
        status:             "Active"
      }
    }));
    deferreds.push(Facade.commitTransactionAsync());

    // Build the new list item via the framework so it's a real LiCallAssetOverview
    // (with full ACL / type-coercion / dirty-tracking) rather than a plain JS
    // object. Setters are used for every property so DomXxx type validation runs.
    var li = BoFactory.instantiate("LiCallAssetOverview", {});
    li.setPKey(PKey.next());
    li.setAssetPKey(newAssetId);
    li.setAstSurveyAstAssetPKey(newAssetId);
    // Stamp the visit key on the freshly-created item NOW. BeforeSaveAsync's Core
    // fan-out hard-gates on dirtyItems[0].getClbMainPKey() and skips the entire save
    // (presence/condition/etc. all lost) when it is empty. prepareAstSurveyItem also
    // backfills clbMainPKey, but only inside its surveyAvailable==="0" block on the
    // CURRENT item — a scanned-then-immediately-saved asset can hit the save gate
    // before that runs, so set it directly here. Fall back to scanning existing items
    // for the visit key when the process flow didn't pass one (mirrors visitAccountId).
    var visitPKey = !Utils.isEmptyString(clbMainPKey) ? clbMainPKey : " ";
    if (visitPKey === " ") {
      for (var v = 0; v < items.length; v++) {
        var candidateVisit = items[v].getClbMainPKey && items[v].getClbMainPKey();
        if (!Utils.isEmptyString(candidateVisit)) {
          visitPKey = candidateVisit;
          break;
        }
      }
    }
    li.setClbMainPKey(visitPKey);
    // Carry the resolved account onto the Li too, so a later re-entry that falls
    // back to scanning existing items (see visitAccountId resolution above) can
    // recover the account from this row instead of the ' ' sentinel.
    li.setBpaCustomerPKey(visitAccountId);
    li.setSerialNumber(serialNumber);
    li.setSurveyAvailable("0");
    li.setCreationDate(Utils.createAnsiDateTimeToday());
    li.setLatestSurveyDate(Utils.createAnsiDateTimeNow());
    li.setPresent("1");
    li.setHidden("0");
    li.setCondition(" ");
    li.setUsage(" ");
    li.setLocation(" ");
    li.setObjectStatus(STATE.NEW | STATE.DIRTY);

    if (assetScanned.getId() == "1") {
      li.setMethod("S");
      li.setPresence("3");
      li.getACL().removeRight(
        AclObjectType.PROPERTY,
        "presence",
        AclPermission.EDIT
      );
    } else {
      li.setMethod("M");
      li.setPresence("1");
    }

    me.addListItems([li], undefined, true /* prepend to keep order */);

    itemToSelect = li;
  } else {
    //add a new list item
    var li = {
      pKey: PKey.next(),
      serialNumber: serialNumber,
      surveyAvailable: "0",
      astSurveyCreationDate: Utils.createAnsiDateTimeToday(),
      latestSurveyDate: Utils.createAnsiDateTimeNow(),
      present: "1",
      hidden: "0",
      astSurveyCondition: " ",
      astSurveyUsage: " ",
      astSurveyLocation: " ",
      objectStatus: STATE.NEW | STATE.DIRTY,
    };

    me.addListItems([li], undefined, true /* prepend to keep order */);

    if (assetScanned.getId() == "1") {
      li.method = "S";
      li.presence = "3";
      //Set EA Rights
      li.getACL().removeRight(
        AclObjectType.PROPERTY,
        "presence",
        AclPermission.EDIT
      );
    } else {
      li.method = "M";
      li.presence = "1";
    }

    itemToSelect = li;
  }
}

me.resetFilter("present");
me.resetFilter("blindMode");
me.setCurrentByPKey(itemToSelect.getPKey());
promise = when.all(deferreds);

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}