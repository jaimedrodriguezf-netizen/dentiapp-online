'use client'

import React, { useCallback, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { ClinicalEvolution, TreatmentPlan, TreatmentPlanItem } from '@/types/treatment'
import TreatmentPlanManager from './TreatmentPlanManager'
import { DentalCatalogItem } from './treatmentPlanHelpers'
import InteractiveTreatmentOdontogram from '@/components/odontology/odontogram/InteractiveTreatmentOdontogram'
import { EvolveItemModal } from '@/components/odontology/evolution/EvolveItemModal'
import { EvolutionsHistoryList } from '@/components/odontology/evolution/EvolutionsHistoryList'
import { getTreatmentPlans } from '@/app/(tenant)/[slug]/odontology/treatments/actions'
import { getPlanEvolutions } from '@/app/(tenant)/[slug]/odontology/evolution/actions'

export interface TreatmentPlanWorkspaceProps {
  patientId: string
  slug: string
  initialPlans?: TreatmentPlan[]
  initialEvolutions?: ClinicalEvolution[]
  catalogProcedures?: DentalCatalogItem[]
  currentDoctor?: {
    id: string
    name: string
  }
}

function selectInitialPlan(plans: TreatmentPlan[]): TreatmentPlan | null {
  return plans.find((plan) => plan.is_primary) ?? plans[0] ?? null
}

export default function TreatmentPlanWorkspace({
  patientId,
  slug,
  initialPlans = [],
  initialEvolutions = [],
  catalogProcedures,
  currentDoctor,
}: TreatmentPlanWorkspaceProps) {
  const [plans, setPlans] = useState<TreatmentPlan[]>(() => initialPlans)
  const [activePlan, setActivePlan] = useState<TreatmentPlan | null>(() => selectInitialPlan(initialPlans))
  const [evolutions, setEvolutions] = useState<ClinicalEvolution[]>(() => initialEvolutions)
  const [isLoadingEvolutions, setIsLoadingEvolutions] = useState(false)
  const [refreshErrors, setRefreshErrors] = useState<string[]>([])
  const [managerRevision, setManagerRevision] = useState(0)
  const [evolveTarget, setEvolveTarget] = useState<{
    item: TreatmentPlanItem
    plan: TreatmentPlan
  } | null>(null)
  const activePlanIdRef = useRef<string | null>(activePlan?.id ?? null)

  const loadEvolutionsForPlan = useCallback(async (planId: string) => {
    setIsLoadingEvolutions(true)
    try {
      const result = await getPlanEvolutions(planId)
      if (activePlanIdRef.current !== planId) return
      if (result.success) {
        setEvolutions(result.data)
        setRefreshErrors([])
      } else {
        setRefreshErrors([
          result.error || 'No se pudieron cargar las evoluciones clínicas del plan.',
        ])
      }
    } catch (err: unknown) {
      if (activePlanIdRef.current !== planId) return
      setRefreshErrors([
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las evoluciones clínicas del plan.',
      ])
    } finally {
      if (activePlanIdRef.current === planId) {
        setIsLoadingEvolutions(false)
      }
    }
  }, [])

  const handleActivePlanChange = useCallback(
    (nextPlan: TreatmentPlan | null) => {
      setActivePlan(nextPlan)
      const nextPlanId = nextPlan?.id ?? null
      if (nextPlanId === activePlanIdRef.current) return

      activePlanIdRef.current = nextPlanId
      if (!nextPlanId) {
        setEvolutions([])
        setIsLoadingEvolutions(false)
        return
      }

      void loadEvolutionsForPlan(nextPlanId)
    },
    [loadEvolutionsForPlan]
  )

  const handleActivePlanUpdate = useCallback((nextPlan: TreatmentPlan | null) => {
    setActivePlan(nextPlan)
  }, [])

  const handleEvolveItem = useCallback((item: TreatmentPlanItem, plan: TreatmentPlan) => {
    setEvolveTarget({ item, plan })
  }, [])

  const handleCloseEvolveModal = useCallback(() => {
    setEvolveTarget(null)
  }, [])

  const refreshAfterEvolution = useCallback(
    async (planId: string) => {
      const errors: string[] = []
      let refreshedPlans: TreatmentPlan[] | null = null
      let refreshedEvolutions: ClinicalEvolution[] | null = null

      try {
        refreshedPlans = await getTreatmentPlans(patientId, slug)
      } catch (err: unknown) {
        errors.push(
          err instanceof Error
            ? err.message
            : 'No se pudieron actualizar los planes de tratamiento.'
        )
      }

      try {
        const evolutionResult = await getPlanEvolutions(planId)
        if (evolutionResult.success) {
          refreshedEvolutions = evolutionResult.data
        } else {
          errors.push(
            evolutionResult.error || 'No se pudieron actualizar las evoluciones clínicas.'
          )
        }
      } catch (err: unknown) {
        errors.push(
          err instanceof Error
            ? err.message
            : 'No se pudieron actualizar las evoluciones clínicas.'
        )
      }

      setRefreshErrors(errors)

      if (refreshedPlans) {
        setPlans(refreshedPlans)
        setActivePlan((currentPlan) => {
          const currentId = currentPlan?.id ?? activePlanIdRef.current
          const matchingPlan = currentId
            ? refreshedPlans.find((plan) => plan.id === currentId)
            : null
          return matchingPlan ?? selectInitialPlan(refreshedPlans)
        })
        setManagerRevision((revision) => revision + 1)
      }
      if (refreshedEvolutions) {
        setEvolutions(refreshedEvolutions)
      }
    },
    [patientId, slug]
  )

  const handleEvolutionSuccess = useCallback(
    (evolution: ClinicalEvolution) => {
      const planId = evolveTarget?.plan.id ?? evolution.plan_id
      void refreshAfterEvolution(planId)
    },
    [evolveTarget, refreshAfterEvolution]
  )

  return (
    <div className="space-y-6">
      {refreshErrors.length > 0 && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            {refreshErrors.map((message, index) => (
              <p key={`${index}-${message}`}>{message}</p>
            ))}
          </div>
        </div>
      )}

      <TreatmentPlanManager
        key={`${managerRevision}-${patientId}`}
        initialPlans={plans}
        initialActivePlanId={activePlan?.id}
        patientId={patientId}
        slug={slug}
        catalogProcedures={catalogProcedures}
        onEvolveItem={handleEvolveItem}
        onActivePlanChange={handleActivePlanChange}
        onActivePlanUpdate={handleActivePlanUpdate}
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="text-base font-black text-gray-900 tracking-tight">
            Odontograma del Plan Activo
          </h2>
          <InteractiveTreatmentOdontogram items={activePlan?.items ?? []} />
        </div>

        <div>
          <EvolutionsHistoryList
            evolutions={evolutions}
            items={activePlan?.items ?? []}
            isLoading={isLoadingEvolutions}
          />
        </div>
      </div>

      <EvolveItemModal
        isOpen={evolveTarget !== null}
        onClose={handleCloseEvolveModal}
        planId={evolveTarget?.plan.id ?? activePlan?.id ?? ''}
        patientId={patientId}
        items={evolveTarget ? [evolveTarget.item] : []}
        currentDoctor={currentDoctor}
        slug={slug}
        onSuccess={handleEvolutionSuccess}
      />
    </div>
  )
}
