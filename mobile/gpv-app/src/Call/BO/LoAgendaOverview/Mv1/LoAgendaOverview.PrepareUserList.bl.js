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
 * @function prepareUserList
 * @this LoAgendaOverview
 * @kind listobject
 * @async
 * @namespace CORE
 * @param {String} currentResponsiblePKey
 * @returns promise
 */
function prepareUserList(currentResponsiblePKey){
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

var jsonQuery = {
  "params": [{"field": "currentResponsiblePKey", "value": currentResponsiblePKey}]
};

var promise = BoFactory.loadObjectByParamsAsync("LoTeamOfUser", jsonQuery)
  .then(function(teamOfUser) {
    var userList = BoFactory.instantiate("LoGenericOption");
    var items = [];

    var teamItems = teamOfUser.getAllItems();
    for (var i = 0; i < teamItems.length; i++) {
      var teamItem = teamItems[i];
      var isSelf = teamItem.getIsSelf() === "1";
      var displayName = isSelf ? teamItem.getUserName() + " (" + Localization.resolve("AgendaUserYouSuffix", "You") + ")" : teamItem.getUserName();
      items.push({
        pKey: teamItem.getUserPKey(),
        value: teamItem.getUserPKey(),
        displayValue: displayName,
        isSelected: isSelf ? "1" : "0"
      });
    }

    userList.addItems(items);
    return userList;
  });

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return promise;
}
