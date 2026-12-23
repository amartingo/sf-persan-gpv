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
 * @function getVisitCreationToasterText
 * @description Resolves the "visit created" toaster text. In Lumina, uses the parameterized
 * label (Localization.resolve 3-arg + Utils.templateString) to substitute the customer name into
 * "{customer}". Visit creation supports a no-customer path: when no customer name is available,
 * falls back to the generic "New visit has been created successfully". In legacy UX, always
 * returns the static generic label unchanged.
 * @this BoSalesCockpitHelper
 * @kind businessobject
 * @namespace CORE
 * @param {String} customerName the name of the customer the visit was created for (may be empty)
 * @returns sToasterText
 */
function getVisitCreationToasterText(customerName){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var sToasterText;

if (UxManager.isLuminaEnabled() && !Utils.isEmptyString(customerName)) {
  sToasterText = Localization.resolve(
    "Toaster_VisitCreationSuccessful_Lumina",
    "New visit for {customer} has been created",
    { "customer": customerName });
} else {
  // Legacy UX, or a Lumina visit created without a customer: keep the generic confirmation.
  sToasterText = Localization.resolve("Toaster_VisitCreationSuccessful");
}

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return sToasterText;
}
