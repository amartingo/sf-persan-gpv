/**
 * Pone el action plan GPV (GPV_Config__mdt.Default.Plantilla_Plan_Accion__c) a las visitas de los
 * usuarios GPV (asignados al permission set GPV_CG_Offline_Mobile_Access) y deja sus tareas listas
 * para el móvil. Camino Retail Execution: la visita va sin visit template (flow GPV_Visita_Plantilla_Unica).
 *
 * - Se ejecuta en un Queueable encolado desde el trigger de Visit (after insert): así corre después
 *   de los flows after-save y de la transacción de subida del móvil.
 * - apply() es idempotente: si la visita ya tiene el plan con items, solo enlaza tareas y corrige propietarios.
 * - Si la visita ya tiene otro action plan Retail (solo cabe uno), no se toca y queda en el log.
 * - AssessmentTask es Private: todas las tareas de la visita pasan a ser del visitante.
 * - Tareas creadas en el móvil (RecordAction, sin TaskDefinitionId, mismo nombre que el item):
 *   se conservan (mantienen su Id y lo que se guardó sin conexión), reciben TaskDefinitionId y
 *   SequenceNumber de la tarea del plan, y se borra la del plan.
 * - Si una visita queda sin plan o sin tareas, se reencola (máx. MAX_INTENTOS) y al final lanza
 *   una excepción para que el trabajo salga como Failed en Setup > Apex Jobs.
 */
public without sharing class GPV_VisitaPlanService implements Queueable {

    public static final String PS_MOVIL = 'GPV_CG_Offline_Mobile_Access';
    @TestVisible static final Integer MAX_INTENTOS = 3;
    @TestVisible static String plantillaOverride;

    public class GPV_VisitaPlanException extends Exception {}

    private final Set<Id> visitIds;
    private final Integer intento;

    public GPV_VisitaPlanService(Set<Id> visitIds, Integer intento) {
        this.visitIds = visitIds;
        this.intento = intento;
    }

    public void execute(QueueableContext ctx) {
        Set<Id> pendientes = apply(visitIds);
        if (pendientes.isEmpty()) {
            return;
        }
        if (intento + 1 < MAX_INTENTOS && !Test.isRunningTest()) {
            System.enqueueJob(new GPV_VisitaPlanService(pendientes, intento + 1));
        } else if (intento + 1 >= MAX_INTENTOS) {
            throw new GPV_VisitaPlanException('Visitas sin plan GPV tras ' + MAX_INTENTOS + ' intentos: ' + pendientes);
        }
    }

    /** Encola el proceso para las visitas indicadas (desde el trigger de Visit). */
    public static void encolar(Set<Id> ids) {
        if (ids == null || ids.isEmpty() || nombrePlantilla() == null) {
            return;
        }
        if (Limits.getQueueableJobs() >= Limits.getLimitQueueableJobs()) {
            System.debug(LoggingLevel.ERROR, 'GPV: sin cupo de Queueable; visitas sin plan: ' + ids);
            return;
        }
        System.enqueueJob(new GPV_VisitaPlanService(ids, 0));
    }

    public static String nombrePlantilla() {
        if (plantillaOverride != null) {
            return plantillaOverride;
        }
        GPV_Config__mdt cfg = GPV_Config__mdt.getInstance('Default');
        return (cfg == null || String.isBlank(cfg.Plantilla_Plan_Accion__c)) ? null : cfg.Plantilla_Plan_Accion__c;
    }

    public static Set<Id> usuariosGpv() {
        Set<Id> ids = new Set<Id>();
        for (PermissionSetAssignment psa : [SELECT AssigneeId FROM PermissionSetAssignment WHERE PermissionSet.Name = :PS_MOVIL]) {
            ids.add(psa.AssigneeId);
        }
        return ids;
    }

    /** Crea el plan donde falte, enlaza tareas del móvil y corrige propietarios. Devuelve las visitas que siguen sin plan o sin tareas. */
    public static Set<Id> apply(Set<Id> ids) {
        Set<Id> pendientes = new Set<Id>();
        String nombre = nombrePlantilla();
        if (nombre == null || ids == null || ids.isEmpty()) {
            return pendientes;
        }
        List<ActionPlanTemplateVersion> versiones = [
            SELECT Id, ActionPlanTemplateId FROM ActionPlanTemplateVersion
            WHERE ActionPlanTemplate.Name = :nombre AND Status = 'Final'
            ORDER BY CreatedDate DESC LIMIT 1
        ];
        if (versiones.isEmpty()) {
            System.debug(LoggingLevel.ERROR, 'GPV: no hay versión Final de la action plan template ' + nombre);
            return pendientes;
        }
        ActionPlanTemplateVersion version = versiones[0];

        Map<Id, Visit> visitas = new Map<Id, Visit>([
            SELECT Id, VisitorId, PlannedVisitStartTime FROM Visit
            WHERE Id IN :ids AND VisitorId IN :usuariosGpv()
        ]);
        if (visitas.isEmpty()) {
            return pendientes;
        }

        Map<Id, Id> planGpvPorVisita = new Map<Id, Id>();
        Set<Id> conOtroPlan = new Set<Id>();
        for (ActionPlan ap : [
            SELECT Id, TargetId, ActionPlanTemplateVersion.ActionPlanTemplateId FROM ActionPlan
            WHERE TargetId IN :visitas.keySet() AND ActionPlanType = 'Retail'
        ]) {
            if (ap.ActionPlanTemplateVersion.ActionPlanTemplateId == version.ActionPlanTemplateId) {
                planGpvPorVisita.put(ap.TargetId, ap.Id);
            } else {
                conOtroPlan.add(ap.TargetId);
            }
        }

        List<Visit> sinPlan = new List<Visit>();
        Set<Id> visitantes = new Set<Id>();
        for (Visit v : visitas.values()) {
            if (planGpvPorVisita.containsKey(v.Id)) {
                continue;
            }
            if (conOtroPlan.contains(v.Id)) {
                System.debug(LoggingLevel.WARN, 'GPV: la visita ' + v.Id + ' ya tiene otro action plan Retail; no se añade el GPV');
                continue;
            }
            sinPlan.add(v);
            visitantes.add(v.VisitorId);
        }

        if (!sinPlan.isEmpty()) {
            compartirPlantilla(version.ActionPlanTemplateId, visitantes);
            List<ActionPlan> nuevos = new List<ActionPlan>();
            for (Visit v : sinPlan) {
                nuevos.add(new ActionPlan(
                    Name = nombre,
                    ActionPlanTemplateVersionId = version.Id,
                    TargetId = v.Id,
                    ActionPlanType = 'Retail',
                    ActionPlanState = 'Not Started',
                    StartDate = v.PlannedVisitStartTime != null ? v.PlannedVisitStartTime.date() : Date.today(),
                    OwnerId = v.VisitorId
                ));
            }
            List<Database.SaveResult> res = Database.insert(nuevos, false);
            for (Integer i = 0; i < res.size(); i++) {
                if (res[i].isSuccess()) {
                    planGpvPorVisita.put(sinPlan[i].Id, res[i].getId());
                } else {
                    System.debug(LoggingLevel.ERROR, 'GPV: no se pudo crear el plan de la visita ' + sinPlan[i].Id + ': ' + res[i].getErrors());
                    pendientes.add(sinPlan[i].Id);
                }
            }
        }

        enlazarTareasMovil(visitas.keySet());
        asignarPropietarios(visitas);

        // Comprobación: plan con items y tareas
        Map<Id, Integer> itemsPorPlan = new Map<Id, Integer>();
        for (AggregateResult ar : [SELECT ActionPlanId p, COUNT(Id) n FROM ActionPlanItem WHERE ActionPlanId IN :planGpvPorVisita.values() GROUP BY ActionPlanId]) {
            itemsPorPlan.put((Id) ar.get('p'), (Integer) ar.get('n'));
        }
        Set<Id> conTareas = new Set<Id>();
        for (AggregateResult ar : [SELECT ParentId v FROM AssessmentTask WHERE ParentId IN :planGpvPorVisita.keySet() AND TaskType = 'RecordAction' GROUP BY ParentId]) {
            conTareas.add((Id) ar.get('v'));
        }
        for (Id visitaId : planGpvPorVisita.keySet()) {
            Integer items = itemsPorPlan.get(planGpvPorVisita.get(visitaId));
            if (items == null || items == 0 || !conTareas.contains(visitaId)) {
                System.debug(LoggingLevel.ERROR, 'GPV: plan sin items o sin tareas en la visita ' + visitaId + ' (¿el usuario puede leer la template?)');
                pendientes.add(visitaId);
            }
        }
        return pendientes;
    }

    /** Quien crea el ActionPlan tiene que poder leer la template; si no, el plan sale sin tareas y sin error. */
    @TestVisible
    static void compartirPlantilla(Id templateId, Set<Id> usuarios) {
        List<ActionPlanTemplateShare> shares = new List<ActionPlanTemplateShare>();
        for (Id u : usuarios) {
            List<UserRecordAccess> acc = [SELECT RecordId, HasReadAccess FROM UserRecordAccess WHERE UserId = :u AND RecordId = :templateId];
            if (acc.isEmpty() || !acc[0].HasReadAccess) {
                shares.add(new ActionPlanTemplateShare(ParentId = templateId, UserOrGroupId = u, AccessLevel = 'Read', RowCause = 'Manual'));
            }
        }
        if (!shares.isEmpty()) {
            for (Database.SaveResult r : Database.insert(shares, false)) {
                if (!r.isSuccess()) {
                    System.debug(LoggingLevel.ERROR, 'GPV: no se pudo compartir la template: ' + r.getErrors());
                }
            }
        }
    }

    /** Conserva las tareas creadas en el móvil y les copia la definición de la tarea del plan (que se borra). */
    public static void enlazarTareasMovil(Set<Id> ids) {
        Map<String, AssessmentTask> delPlan = new Map<String, AssessmentTask>();
        Map<String, AssessmentTask> delMovil = new Map<String, AssessmentTask>();
        for (AssessmentTask t : [
            SELECT Id, Name, ParentId, TaskDefinitionId, SequenceNumber FROM AssessmentTask
            WHERE ParentId IN :ids AND TaskType = 'RecordAction' ORDER BY CreatedDate
        ]) {
            String clave = t.ParentId + '|' + t.Name;
            if (t.TaskDefinitionId != null) {
                delPlan.put(clave, t);
            } else if (!delMovil.containsKey(clave)) {
                delMovil.put(clave, t);
            }
        }
        if (delMovil.isEmpty() || delPlan.isEmpty()) {
            return;
        }
        Set<Id> conKpis = new Set<Id>();
        for (RetailVisitKpi k : [SELECT AssessmentTaskId FROM RetailVisitKpi WHERE AssessmentTaskId IN :new Map<Id, AssessmentTask>(delPlan.values()).keySet()]) {
            conKpis.add(k.AssessmentTaskId);
        }
        List<AssessmentTask> borrar = new List<AssessmentTask>();
        List<AssessmentTask> actualizar = new List<AssessmentTask>();
        for (String clave : delMovil.keySet()) {
            AssessmentTask p = delPlan.get(clave);
            if (p == null) {
                continue;
            }
            if (conKpis.contains(p.Id)) {
                System.debug(LoggingLevel.WARN, 'GPV: la tarea del plan ' + p.Id + ' ya tiene KPIs; no se enlaza la del móvil');
                continue;
            }
            AssessmentTask m = delMovil.get(clave);
            borrar.add(p);
            actualizar.add(new AssessmentTask(Id = m.Id, TaskDefinitionId = p.TaskDefinitionId, SequenceNumber = p.SequenceNumber));
        }
        if (!borrar.isEmpty()) {
            delete borrar;
            update actualizar;
        }
    }

    /** AssessmentTask es Private: las tareas tienen que ser del visitante para que bajen al móvil. */
    static void asignarPropietarios(Map<Id, Visit> visitas) {
        List<AssessmentTask> cambiar = new List<AssessmentTask>();
        for (AssessmentTask t : [SELECT Id, ParentId, OwnerId FROM AssessmentTask WHERE ParentId IN :visitas.keySet()]) {
            Id visitante = visitas.get(t.ParentId).VisitorId;
            if (visitante != null && t.OwnerId != visitante) {
                cambiar.add(new AssessmentTask(Id = t.Id, OwnerId = visitante));
            }
        }
        if (!cambiar.isEmpty()) {
            update cambiar;
        }
    }
}
