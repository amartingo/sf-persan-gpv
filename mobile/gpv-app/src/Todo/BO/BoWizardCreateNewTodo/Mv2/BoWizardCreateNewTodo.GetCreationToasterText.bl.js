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
 * @function getCreationToasterText
 * @description Resolves the "user task created" toaster text. In Lumina, uses the
 * parameterized label (Localization.resolve 3-arg + Utils.templateString) to substitute the
 * responsible user's name into "{responsible}". In legacy UX, returns the static generic label.
 * @this BoWizardCreateNewTodo
 * @kind businessobject
 * @namespace CORE
 * @returns sToasterText
 */
function getCreationToasterText(){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var sToasterText;

if (UxManager.isLuminaEnabled()) {
  var sResponsibleName = me.getLuUser().getName();
  sToasterText = Localization.resolve(
    "Toaster_UserTaskCreated_Lumina",
    "New user task assigned to {responsible} has been created",
    { "responsible": sResponsibleName });
} else {
  sToasterText = Localization.resolve("Toaster_UserTaskCreated");
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return sToasterText;
}
