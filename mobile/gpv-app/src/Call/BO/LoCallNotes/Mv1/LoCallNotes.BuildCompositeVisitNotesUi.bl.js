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
 * Splits getNotesForCard output into Today vs Previous lists and UI flags for the Visit Notes
 * composite card content (CompositeCardContent / ContentSection).
 *
 * @function buildCompositeVisitNotesUi
 * @this LoCallNotes
 * @kind listobject
 * @namespace CORE
 * @param {DomPKey} clbMainPKey
 * @param {Object} loToday
 * @param {Object} loPrevious
 * @returns compositeUi
 */
function buildCompositeVisitNotesUi(clbMainPKey, loToday, loPrevious) {
    var me = this;
    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code below.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    function mapItemForCompositeRow(src) {
        // Always show the note's (visit) date as the row header, in both sections.
        // No "added by" / author line is shown (not part of the design).
        return {
            pKey: src.pKey,
            bpaMainPKey: src.bpaMainPKey,
            noteDate: src.noteDate,
            text: src.text,
            shortText: src.shortText,
            responsiblePKey: src.responsiblePKey,
            responsibleName: src.responsibleName,
            noteSubText: src.noteSubText,
            dateText: Localization.localize(src.noteDate, "date"),
            noteText: src.text
        };
    }

    loToday.removeAllItems();
    loPrevious.removeAllItems();

    var items = me.getAllItems();
    var currentVisitNote = null;
    var otherItems = [];
    var i;

    // Bucket by visit identity, not by calendar date: each note row IS a Visit
    // (pKey = Visit.Id). The note for the opened visit is the row whose pKey
    // matches clbMainPKey; all other rows are notes from earlier visits.
    //
    // getNotesForCard injects a placeholder row for the opened visit even when it
    // has no note text (and hides it from the legacy card via a runtime "pKey NE"
    // filter). getAllItems() ignores that filter, so we must skip empty-text rows
    // here — otherwise the placeholder renders as an empty Today row (date header,
    // blank body) instead of showing the "no note yet" message.
    for (i = 0; i < items.length; i++) {
        if (Utils.isEmptyString(items[i].text)) {
            continue;
        }
        if (items[i].pKey === clbMainPKey && currentVisitNote === null) {
            currentVisitNote = items[i];
        } else {
            otherItems.push(items[i]);
        }
    }

    var todayHead = currentVisitNote;
    var previousSource = otherItems;

    if (todayHead) {
        loToday.addItems([mapItemForCompositeRow(todayHead)]);
    }

    var previousRows = [];
    for (i = 0; i < previousSource.length; i++) {
        previousRows.push(mapItemForCompositeRow(previousSource[i]));
    }
    var maxPreviousInCard = 2;
    var previousRowsForCard = previousRows.slice(0, maxPreviousInCard);
    if (previousRowsForCard.length > 0) {
        loPrevious.addItems(previousRowsForCard);
    }

    // Count only real previous notes (placeholder + opened-visit head already excluded).
    var previousTotal = previousSource.length;
    var previousShown = previousRowsForCard.length;
    var previousSectionTitle = previousShown > 0
        ? Localization.resolve("CardVisitNotes_PreviousSection") + " (" + previousShown + "/" + previousTotal + ")"
        : "";

    var hasTodayNote = todayHead ? "1" : "0";
    var hasNoTodayNote = todayHead ? "0" : "1";
    var hasPreviousNotes = previousRowsForCard.length > 0 ? "1" : "0";

    var compositeUi = {
        hasTodayNote: hasTodayNote,
        hasNoTodayNote: hasNoTodayNote,
        hasPreviousNotes: hasPreviousNotes,
        previousSectionTitle: previousSectionTitle
    };

    ///////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                           //
    //               Add your customizing javaScript code above.                                 //
    //                                                                                           //
    ///////////////////////////////////////////////////////////////////////////////////////////////

    return compositeUi;
}
