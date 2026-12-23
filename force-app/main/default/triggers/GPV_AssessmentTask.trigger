/** GPV: enlaza con el action plan las tareas creadas en el móvil cuando llegan después del plan (ver GPV_VisitaPlanService). */
trigger GPV_AssessmentTask on AssessmentTask (after insert) {
    Set<Id> visitas = new Set<Id>();
    for (AssessmentTask t : Trigger.new) {
        if (t.TaskType == 'RecordAction' && t.TaskDefinitionId == null && t.ParentId != null
                && t.ParentId.getSObjectType() == Visit.SObjectType) {
            visitas.add(t.ParentId);
        }
    }
    if (!visitas.isEmpty() && GPV_VisitaPlanService.nombrePlantilla() != null) {
        GPV_VisitaPlanService.enlazarTareasMovil(visitas);
    }
}
