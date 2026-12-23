/** GPV: encola el action plan de las visitas nuevas de usuarios GPV (ver GPV_VisitaPlanService). */
trigger GPV_Visit on Visit (after insert) {
    Set<Id> ids = new Set<Id>();
    for (Visit v : Trigger.new) {
        if (v.VisitorId != null) {
            ids.add(v.Id);
        }
    }
    GPV_VisitaPlanService.encolar(ids);
}
