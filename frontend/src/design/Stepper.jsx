import React from 'react';
import { Check } from 'lucide-react';

/**
 * Spec 037: indicador de pasos secuenciales para flujos guiados (importación, restablecimiento, solicitudes).
 */
export function Stepper({ steps = [], currentStep = 0, ariaLabel = 'Progreso de pasos', className = '' }) {
  return (
    <ol className={`ff-stepper ${className}`.trim()} aria-label={ariaLabel}>
      {steps.map((step, index) => {
        const state = index < currentStep ? 'done' : index === currentStep ? 'current' : 'upcoming';
        return (
          <li
            key={step.id ?? index}
            className={`ff-stepper__item ff-stepper__item--${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="ff-stepper__bullet" aria-hidden="true">
              {state === 'done' ? <Check size={15} strokeWidth={2.5} /> : index + 1}
            </span>
            <span className="ff-stepper__content">
              <span className="ff-stepper__label">{step.label}</span>
              {step.description && <span className="ff-stepper__desc">{step.description}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
