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
 * -> namespace: Use CORE or CUSTOM. If you are a Salesforce client or an implementation partner, always use CUSTOM to enable a seamless release upgrade.
 * -> maxRuntime: Maximum time this function is allowed to run, takes integer value in ms. If the max time is exceeded, error is logged.
 * -> returns: Type and variable name in which the return value is stored.
 *
 * ------- METHOD RELEVANT GENERATOR PARAMETERS BELOW - ADAPT WITH CAUTION -------
 * @function setEARightsOfSurveyColumns
 * @this BoJobManager
 * @kind businessobject
 * @param {String} posId - current POS
 * @param {BoCall} boCall
 * @param {LoJobProducts} loProducts
 * @namespace CORE
 * @description Sets the visibility and editability of survey columns based on the current POS (Point of Sale) and visit status. 
 *  It hides POS-specific columns when viewing store-level data, ensures columns are visible for the current measure type (Store or POS),
 *  and locks editing if the call is read-only.
 */
function setEARightsOfSurveyColumns(posId, boCall, loProducts){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////
    
    // In Core, the POS/Store outlet distinction no longer exists in the data model —
    // LoSurveyColumns is always loaded with measureType "StoreInStore". Legacy mode
    // derives the type from posId (' ' = store-level, otherwise POS-level).
    var currentMeasureType;
    if (Utils.isCoreMode()) {
      currentMeasureType = "StoreInStore";
    } else {
      currentMeasureType = (posId == " ") ? "Store" : "POS";
    }
    var loSurveyColumns = me.getLoSurveyColumns().getAllItems();
    var liSurveyColumn;
    var idxSurveyColumn;
    var visible;
    var acl = loProducts.getACL();
    var columnName;

    //survey columns must not be editable if visit is read only
    var surveyColumsEditable = !boCall.isReadOnly();

    //hide or lock survey columns
    //in current version we support only Store related survey questions
    //--> Means all survey columns with measure type 'POS' are hidden
    for (idxSurveyColumn = 0; idxSurveyColumn < loSurveyColumns.length; idxSurveyColumn++) {

        liSurveyColumn = loSurveyColumns[idxSurveyColumn];
        visible = (liSurveyColumn.getMeasureType() === currentMeasureType);
        columnName = liSurveyColumn.getDisplayColumnName();

        if (visible) {
            acl.addRight(AclObjectType.PROPERTY, columnName, AclPermission.VISIBLE);
        }
        else {
            acl.removeRight(AclObjectType.PROPERTY, columnName, AclPermission.VISIBLE);
        }
        if (surveyColumsEditable) {
            acl.addRight(AclObjectType.PROPERTY, columnName, AclPermission.EDIT);
        }
        else {
            acl.removeRight(AclObjectType.PROPERTY, columnName, AclPermission.EDIT);
        }
    }
    
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    
}