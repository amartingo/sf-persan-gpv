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
 * @function beforeSaveAsync
 * @this LoCallAttachments
 * @kind listobject
 * @async
 * @namespace CORE
 * @param {Object} context
 * @returns promise
 */
function beforeSaveAsync(context){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

// Pictures (Core data model): a two-phase save for picture attachments.
//   Phase A persists the picture blobs.
//   Phase B creates, updates or deletes each picture's ATCD record (AssessmentTaskContentDocument).
//           An ATCD is created for every newly captured picture, whether or not it was tagged;
//           it is only updated or deleted once it already exists. Any parent task left with no
//           pictures is cleaned up.
// The legacy (non-Core) path simply persists the blobs.

// Resolve the PictureAudit AssessmentTask for a parent, creating one if none exists.
function resolvePictureAuditTaskId(visitPKey) {
  var dataSource = AppManager.getDataSourceByDataSourceName("DsBoJobManager");
  var stmt = dataSource.getCustomStatement("ExistingPictureAuditTaskForVisit")({
    clbMainPKey: visitPKey
  });

  return Facade.executeQueries([stmt]).then(function(result) {
    if (result[0] && result[0][0] && result[0][0].Id) {
      return result[0][0].Id;
    }

    // Create new PictureAudit AT
    var newTaskPKey = PKey.next();

    return Facade.putTrackedObjectInTransaction({
      name: "AssessmentTask",
      idAttribute: "Id",
      idProperty: "pKey",
      mapping: {
        "pKey": "Id",
        "parentId": "ParentId",
        "name": "Name",
        "taskType": "TaskType",
        "ownerPKey": "AssignedToId",
        "internalOrgUnitId": "InternalOrganizationUnitId",
        "startTime": "StartTime",
        "status": "Status"
      },
      changeType: "N",
      data: {
        "pKey": newTaskPKey,
        "parentId": visitPKey,
        // M2C_TODO_PICTURE_TAGGING: AssessmentTask name should confirm with UI/UX Team"
        "name": "Picture Audit",
        "taskType": "PictureAudit",
        "ownerPKey": ApplicationContext.get("user").getPKey(),
        "internalOrgUnitId": ApplicationContext.get("user").getInternalOrgUnitId(),
        "startTime": Utils.createAnsiDateTimeNow(),
        "status": BLConstants.ASSESSMENT_TASK.STATUS_IN_PROGRESS
      }
    }).then(function() {
      return newTaskPKey;
    });
  });
}

// Build a resolver that maps a picture's parent key to its AssessmentTask id,
// caching the result so each parent is resolved at most once per save.
function AssessmentTaskIdResolver() {
  var pictureAuditTaskIdByParent = {};

  function getOrCreatePictureAuditTaskId(parentPKey) {
    if (!pictureAuditTaskIdByParent[parentPKey]) {
      pictureAuditTaskIdByParent[parentPKey] = resolvePictureAuditTaskId(parentPKey);
    }
    return pictureAuditTaskIdByParent[parentPKey];
  }

  return function resolveAssessmentTaskId(clbMainPKey) {
    var rvkpiIdToAssessmentTaskIdMap = me.rvkpiIdToAssessmentTaskId || {};
    if (Utils.isDefined(rvkpiIdToAssessmentTaskIdMap[clbMainPKey])) {
      // Store-check picture: use the AssessmentTask id supplied by the question save.
      return when.resolve(rvkpiIdToAssessmentTaskIdMap[clbMainPKey]);
    }
    // Visit-level picture: get or create the parent's PictureAudit AssessmentTask.
    return getOrCreatePictureAuditTaskId(clbMainPKey);
  };
}

// Delete a parent's PictureAudit AssessmentTask once it has no tagged pictures left.
function deleteEmptyPictureAuditTask(parentPKey) {
  var dataSource = AppManager.getDataSourceByDataSourceName("DsBoJobManager");

  var findStmt = dataSource.getCustomStatement("ExistingPictureAuditTaskForVisit")({
    clbMainPKey: parentPKey
  });

  return Facade.executeQueries([findStmt]).then(function(taskResult) {
    if (!(taskResult[0] && taskResult[0][0] && taskResult[0][0].Id)) {
      // No PictureAudit AT for this parent -> nothing to clean up.
      return when.resolve();
    }

    // No ATCDs remain -> delete the now-empty PictureAudit AT.
    return Facade.putTrackedObjectInTransaction({
      name: "AssessmentTask",
      idAttribute: "Id",
      idProperty: "pKey",
      mapping: {
        "pKey": "Id"
      },
      changeType: "D",
      data: {
        "pKey": taskResult[0][0].Id
      }
    });
  });
}

// Classify every picture by the ATCD change it needs, and count how many pictures will
// still have an ATCD per parent. Must run before Phase A, which resets re-tagged items
// and would otherwise erase the change intent.
//   newItems     -> create ATCD (every newly captured picture gets one, tagged or not)
//   updatedItems -> update ATCD (existing picture re-tagged)
//   deletedItems -> delete ATCD (picture removed)
function classifyPictures() {
  var newItems = [];
  var updatedItems = [];
  var deletedItems = [];
  // Per parent, the number of pictures that will still have an ATCD after this save.
  // Used to detect when a parent's AssessmentTask has become empty and can be removed.
  var remainingAttachmentsPerParent = {};

  // BoJobManager.SaveCoreQuestions already deleted the ATCD for a store-check picture whose
  // RVKPI was un-answered this save (it must run before the RVKPI delete, since the ATCD is
  // otherwise orphaned by that cascade). Skip those same ATCD ids here so this save doesn't
  // queue a second DELETE for the identical pKey in the shared transaction buffer.
  var alreadyDeletedAtcdIdSet = {};
  (me.alreadyDeletedAtcdIds || []).forEach(function(atcdId) {
    alreadyDeletedAtcdIdSet[atcdId] = true;
  });

  me.getAllItems().forEach(function(item) {
    var ATCDPKey = item.getAssessmentTaskContentDocPKey();
    var hasATCD = Utils.isDefined(ATCDPKey) && ATCDPKey.trim() !== "";
    var status = item.getObjectStatus();
    var isDeleted = (status & STATE.DELETED) > 0;
    var isDirty = (status & STATE.DIRTY) > 0;
    var isNewOrDirty = (status & (STATE.NEW | STATE.DIRTY)) > 0;

    if (!isDeleted && (hasATCD || isNewOrDirty)) {
      var parentPKey = item.getClbMainPKey();
      remainingAttachmentsPerParent[parentPKey] = (remainingAttachmentsPerParent[parentPKey] || 0) + 1;
    }

    if (!hasATCD && !isDeleted && isNewOrDirty) {
      newItems.push(item);
    } else if (hasATCD && isDeleted) {
      if (!alreadyDeletedAtcdIdSet[ATCDPKey]) {
        deletedItems.push(item);
      }
    } else if (hasATCD && !isDeleted && isDirty) {
      updatedItems.push(item);
    }
  });

  return {
    newItems: newItems,
    updatedItems: updatedItems,
    deletedItems: deletedItems,
    remainingAttachmentsPerParent: remainingAttachmentsPerParent
  };
}

// UPDATE the ATCD tag record for a re-tagged picture (tags + geolocation).
// M2C_TODO_PICTURE_TAGGING: typeTag (AssessmentTaskContentDocument.MerchandisingSectCategory) ships in
// the 266 sync package version. Restore this mapping once that version is available.
function buildATCDUpdate(updItem) {
  return Facade.putTrackedObjectInTransaction({
    name: "AssessmentTaskContentDocument",
    idAttribute: "Id",
    idProperty: "pKey",
    mapping: {
      "pKey": "Id",
      "contentArea": "ContentArea",
      "isCompetitorContent": "IsCompetitorContent"
    },
    changeType: "U",
    data: {
      "pKey": updItem.getAssessmentTaskContentDocPKey(),
      "contentArea": updItem.getAreaTag() || " ",
      "isCompetitorContent": updItem.getCompetitorTag() == "1"
    }
  });
}

// DELETE the ATCD tag record for a removed picture.
function buildATCDDelete(delItem) {
  return Facade.putTrackedObjectInTransaction({
    name: "AssessmentTaskContentDocument",
    idAttribute: "Id",
    idProperty: "pKey",
    mapping: {
      "pKey": "Id"
    },
    changeType: "D",
    data: {
      "pKey": delItem.getAssessmentTaskContentDocPKey()
    }
  });
}

// INSERT a new ATCD for a newly captured picture (tagged or not), linked to its AssessmentTask.
// M2C_TODO_PICTURE_TAGGING: typeTag (AssessmentTaskContentDocument.MerchandisingSectCategory) ships in
// the 266 sync package version. Restore this mapping once that version is available.
function buildATCDInsert(newItem, assessmentTaskId) {
  var newATCDPKey = PKey.next();
  newItem.setAssessmentTaskContentDocPKey(newATCDPKey);

  return Facade.putTrackedObjectInTransaction({
    name: "AssessmentTaskContentDocument",
    idAttribute: "Id",
    idProperty: "pKey",
    mapping: {
      "pKey": "Id",
      "assessmentTaskId": "AssessmentTaskId",
      "contentDocumentId": "ContentDocumentId",
      "geolocationLatitude": "GeolocationLatitude",
      "geolocationLongitude": "GeolocationLongitude",
      "contentArea": "ContentArea",
      "isCompetitorContent": "IsCompetitorContent"
    },
    changeType: "N",
    data: {
      "pKey": newATCDPKey,
      "assessmentTaskId": assessmentTaskId,
      "contentDocumentId": newItem.getAttachmentBlobPKey(),
      "geolocationLatitude": newItem.getLatitude(),
      "geolocationLongitude": newItem.getLongitude(),
      "contentArea": newItem.getAreaTag() || " ",
      "isCompetitorContent": newItem.getCompetitorTag() == "1"
    }
  });
}

// Insert an ATCD for every newly captured picture, tagged or not. Each links to its
// parent's AssessmentTask, so resolve (or create) that task once per distinct parent,
// then insert one record per picture.
function insertATCDsForNewPictures(newItems) {
  var resolveAssessmentTaskId = AssessmentTaskIdResolver();

  var distinctParentKeys = {};
  newItems.forEach(function(it) { distinctParentKeys[it.getClbMainPKey()] = true; });

  var atIdByParent = {};
  return when.all(Object.keys(distinctParentKeys).map(function(clbMainPKey) {
    return resolveAssessmentTaskId(clbMainPKey).then(function(assessmentTaskId) {
      atIdByParent[clbMainPKey] = assessmentTaskId;
    });
  })).then(function() {
    return when.all(newItems.map(function(newItem) {
      return buildATCDInsert(newItem, atIdByParent[newItem.getClbMainPKey()]);
    }));
  });
}

// For every parent that had a picture removed, delete its PictureAudit AssessmentTask
// only if no picture on that parent still keeps an ATCD. Store-check parents are
// skipped: their AssessmentTask is owned by the question lifecycle, not by pictures.
function cleanupEmptyPictureAuditTasks(deletedItems, remainingAttachmentsPerParent) {
  var parentsWithDeletions = {};
  deletedItems.forEach(function(it) {
    parentsWithDeletions[it.getClbMainPKey()] = true;
  });

  var rvkpiIdToAssessmentTaskIdMap = me.rvkpiIdToAssessmentTaskId || {};
  return when.all(Object.keys(parentsWithDeletions).map(function(parentPKey) {
    if (Utils.isDefined(rvkpiIdToAssessmentTaskIdMap[parentPKey])) {
      // Store-check parent: its AssessmentTask is not picture-owned, never delete it here.
      return when.resolve();
    }
    if ((remainingAttachmentsPerParent[parentPKey] || 0) > 0) {
      // At least one picture on this parent keeps its ATCD -> keep the task.
      return when.resolve();
    }
    return deleteEmptyPictureAuditTask(parentPKey);
  }));
}

// Persist the picture attachments and their ATCD records (Core data model).
function saveListAttachmentAsyncWithATCDTagging() {
  var classified = classifyPictures();
  var newItems = classified.newItems;
  var updatedItems = classified.updatedItems;
  var deletedItems = classified.deletedItems;
  var remainingAttachmentsPerParent = classified.remainingAttachmentsPerParent;

  // Phase A: persist the picture blobs.
  return Facade.saveListAttachmentAsync(me, "ClbAttachment", "ClbAttachmentBlob", "attachmentBlob", "attachmentBlobPKey", "fileType")
    .then(function() {
      if (newItems.length === 0 && updatedItems.length === 0 && deletedItems.length === 0) {
        return when.resolve();
      }

      // Phase B: apply the ATCD tag-record change for each classified bucket.
      var ATCDPromises = [];
      updatedItems.forEach(function(updItem) { ATCDPromises.push(buildATCDUpdate(updItem)); });
      deletedItems.forEach(function(delItem) { ATCDPromises.push(buildATCDDelete(delItem)); });
      if (newItems.length > 0) {
        ATCDPromises.push(insertATCDsForNewPictures(newItems));
      }

      return when.all(ATCDPromises).then(function() {
        if (deletedItems.length === 0) {
          return when.resolve();
        }
        return cleanupEmptyPictureAuditTasks(deletedItems, remainingAttachmentsPerParent);
      });
    });
}

var promise;
if (Utils.isCoreMode()) {
  promise = saveListAttachmentAsyncWithATCDTagging();
} else {
  promise = Facade.saveListAttachmentAsync(me, "ClbAttachment", "ClbAttachmentBlob", "attachmentBlob", "attachmentBlobPKey", "fileType");
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
