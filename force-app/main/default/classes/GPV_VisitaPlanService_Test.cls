/**
 * Tests de GPV_VisitaPlanService y de los triggers GPV_Visit / GPV_AssessmentTask.
 * SeeAllData=true: usa la action plan template publicada, el usuario móvil (asignado al permission set
 * GPV_CG_Offline_Mobile_Access) y una tienda suya, como en la org. Todo se deshace al acabar.
 */
@isTest(SeeAllData=true)
private class GPV_VisitaPlanService_Test {

    static User usuarioMovil() {
        return [SELECT Id FROM User WHERE IsActive = true AND Id IN (
                    SELECT AssigneeId FROM PermissionSetAssignment WHERE PermissionSet.Name = :GPV_VisitaPlanService.PS_MOVIL)
                LIMIT 1];
    }

    static Visit nuevaVisita(User u) {
        RetailStore rs = [SELECT Id, AccountId FROM RetailStore WHERE AccountId IN (
                              SELECT cgcloud__Account__c FROM cgcloud__Account_Manager__c WHERE cgcloud__User__c = :u.Id)
                          LIMIT 1];
        Id rt = [SELECT Id FROM RecordType WHERE SobjectType = 'Visit' AND NamespacePrefix = 'cgcloud' AND DeveloperName = 'Default'].Id;
        Datetime inicio = System.now().addDays(1);
        // Como el alta del móvil: llega con la visit template del alta; el flow GPV_Visita_Plantilla_Unica la quita
        List<cgcloud__Visit_Template__c> tpl = [SELECT Id FROM cgcloud__Visit_Template__c WHERE Name = 'GPV Persan' LIMIT 1];
        return new Visit(AccountId = rs.AccountId, PlaceId = rs.Id, VisitorId = u.Id, RecordTypeId = rt, Status = 'Planned',
                         PlannedVisitStartTime = inicio, PlannedVisitEndTime = inicio.addHours(1),
                         cgcloud__Visit_Template__c = tpl.isEmpty() ? null : tpl[0].Id);
    }

    static List<String> nombresTareas() {
        List<String> nombres = new List<String>();
        for (ActionPlanTemplateItem i : [SELECT Name FROM ActionPlanTemplateItem
                                         WHERE ActionPlanTemplateVersion.ActionPlanTemplate.Name = :GPV_VisitaPlanService.nombrePlantilla()
                                         AND ActionPlanTemplateVersion.Status = 'Final' ORDER BY DisplayOrder]) {
            nombres.add(i.Name);
        }
        return nombres;
    }

    static List<AssessmentTask> tareas(Id visitaId) {
        return [SELECT Id, Name, OwnerId, TaskDefinitionId FROM AssessmentTask WHERE ParentId = :visitaId AND TaskType = 'RecordAction' ORDER BY Name];
    }

    @isTest
    static void visitaNuevaRecibePlanSinTemplate() {
        User u = usuarioMovil();
        Visit v = nuevaVisita(u);
        Test.startTest();
        System.runAs(u) {
            insert v;
        }
        Test.stopTest();

        Visit guardada = [SELECT cgcloud__Visit_Template__c, cgcloud__Responsible__c FROM Visit WHERE Id = :v.Id];
        System.assertEquals(null, guardada.cgcloud__Visit_Template__c, 'La visita GPV va sin visit template');
        System.assertEquals(u.Id, guardada.cgcloud__Responsible__c, 'Responsible = visitante');
        List<ActionPlan> planes = [SELECT Id FROM ActionPlan WHERE TargetId = :v.Id];
        System.assertEquals(1, planes.size(), 'Un plan GPV');
        System.assertEquals(nombresTareas().size(), [SELECT COUNT() FROM ActionPlanItem WHERE ActionPlanId = :planes[0].Id]);
        List<AssessmentTask> ts = tareas(v.Id);
        System.assertEquals(nombresTareas().size(), ts.size());
        for (AssessmentTask t : ts) {
            System.assertEquals(u.Id, t.OwnerId, 'Las tareas son del usuario móvil');
            System.assertNotEquals(null, t.TaskDefinitionId);
        }
        // Idempotente
        GPV_VisitaPlanService.apply(new Set<Id>{ v.Id });
        System.assertEquals(1, [SELECT COUNT() FROM ActionPlan WHERE TargetId = :v.Id]);
        System.assertEquals(nombresTareas().size(), tareas(v.Id).size());
    }

    @isTest
    static void tareasDelMovilEnLaMismaSubidaSeConservan() {
        User u = usuarioMovil();
        Visit v = nuevaVisita(u);
        Map<Id, AssessmentTask> delMovil;
        Test.startTest();
        System.runAs(u) {
            insert v;
            List<AssessmentTask> nuevas = new List<AssessmentTask>();
            for (String n : nombresTareas()) {
                nuevas.add(new AssessmentTask(Name = n, TaskType = 'RecordAction', Status = 'NotStarted', ParentId = v.Id));
            }
            insert nuevas;
            delMovil = new Map<Id, AssessmentTask>(nuevas);
        }
        Test.stopTest();

        List<AssessmentTask> ts = tareas(v.Id);
        System.assertEquals(nombresTareas().size(), ts.size(), 'Sin duplicados');
        for (AssessmentTask t : ts) {
            System.assert(delMovil.containsKey(t.Id), 'Se conserva la tarea del móvil: ' + t.Name);
            System.assertNotEquals(null, t.TaskDefinitionId, 'Enlazada al flow del plan');
        }
    }

    @isTest
    static void tareaDelMovilQueLlegaDespuesDelPlan() {
        User u = usuarioMovil();
        Visit v = nuevaVisita(u);
        Test.startTest();
        System.runAs(u) {
            insert v;
        }
        Test.stopTest();
        String nombre = nombresTareas()[0];
        AssessmentTask movil = new AssessmentTask(Name = nombre, TaskType = 'RecordAction', Status = 'NotStarted', ParentId = v.Id);
        System.runAs(u) {
            insert movil;
        }
        List<AssessmentTask> conNombre = [SELECT Id, TaskDefinitionId FROM AssessmentTask WHERE ParentId = :v.Id AND Name = :nombre];
        System.assertEquals(1, conNombre.size());
        System.assertEquals(movil.Id, conNombre[0].Id);
        System.assertNotEquals(null, conNombre[0].TaskDefinitionId);
    }

    @isTest
    static void sinVersionFinalNoHaceNada() {
        GPV_VisitaPlanService.plantillaOverride = 'GPV plantilla inexistente';
        User u = usuarioMovil();
        Visit v = nuevaVisita(u);
        Test.startTest();
        System.runAs(u) {
            insert v;
        }
        Test.stopTest();
        System.assertEquals(0, [SELECT COUNT() FROM ActionPlan WHERE TargetId = :v.Id]);
    }
}
