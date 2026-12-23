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
 * @function afterCreateAsync
 * @this BoMyGpvRevisionProducto
 * @kind businessobject
 * @async
 * @namespace CUSTOM
 * @param {Object} result
 * @param {Object} context
 * @returns promise
 */
function afterCreateAsync(result, context){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

// GPV: nueva revisión de un producto de la tarifa en esta visita, precargada con la última revisión.
var q = (Utils.isDefined(context) && Utils.isDefined(context.jsonQuery)) ? context.jsonQuery : {};
me.setPKey(PKey.next());
me.setVisitaPKey(q.visitaPKey);
me.setCuentaPKey(q.cuentaPKey);
me.setProductoPKey(q.productoPKey);
me.setTarifaPKey(q.tarifaPKey);
me.setEntradaTarifaId(q.entradaTarifaId);
me.setProductName(Utils.isDefined(q.productName) ? q.productName : " ");
me.setEanTexto(Utils.isEmptyString(q.ean) ? "Sin EAN" : "EAN " + q.ean);
me.setFotosTexto("Sin foto");
me.setTieneSurtido("1");
me.setFacing("1");
me.setRoturaStock("0");
me.setPrecio(Utils.isDefined(q.precio) ? q.precio : 0);
me.setFechaComprobacion(Utils.createAnsiDateToday());

var precarga = when.resolve();
if (!Utils.isEmptyString(q.ultimaRevisionPKey)) {
  precarga = BoFactory.loadObjectByParamsAsync("BoMyGpvRevisionProducto", { "pKey": q.ultimaRevisionPKey }).then(function (anterior) {
    if (Utils.isDefined(anterior)) {
      me.setTieneSurtido(anterior.getTieneSurtido());
      me.setPrecio(anterior.getPrecio());
      me.setFacing(anterior.getFacing());
      me.setRoturaStock(anterior.getRoturaStock());
      me.setPromocion(anterior.getPromocion());
      me.setDetalle(anterior.getDetalle());
    }
  }, function () {
    AppLog.error("GPV: no se pudo cargar la revisión anterior " + q.ultimaRevisionPKey);
  });
}

var promise = precarga.then(function () {
  me.setObjectStatus(STATE.NEW | STATE.DIRTY);
  return result;
});

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}