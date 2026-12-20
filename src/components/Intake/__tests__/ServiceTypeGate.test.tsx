import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ServiceTypeGate } from '../ServiceTypeGate';

describe('ServiceTypeGate Component', () => {
  it('renders 2-axis certainty fork with fixed-scope cards and 48-Hour Problem Diagnosis card', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    expect(screen.getByText(/HOW DO YOU WANT TO START\?/i)).toBeDefined();
    expect(screen.getByText(/I know what I need/i)).toBeDefined();
    expect(screen.getByText(/I have a problem, not a spec/i)).toBeDefined();
    expect(screen.getByText(/Full Project Build/i)).toBeDefined();
    expect(screen.getByText(/Quick Service/i)).toBeDefined();
    expect(screen.getByText(/Start with a 48-Hour Problem Diagnosis/i)).toBeDefined();

    expect(screen.getByText(/2–4 Week Turnaround/i)).toBeDefined();
    expect(screen.getByText(/2–7 Day Turnaround/i)).toBeDefined();
    expect(screen.getByText(/Diagnose → Pilot → Expand/i)).toBeDefined();
  });

  it('triggers onSelectType with "full" on clicking Full Project Build', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    const fullBtn = screen.getByText(/Full Project Build/i).closest('button');
    expect(fullBtn).toBeDefined();

    fireEvent.click(fullBtn!);
    expect(onSelect).toHaveBeenCalledWith('full');
  });

  it('triggers onSelectType with "quick" on clicking Quick Service', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    const quickBtn = screen.getByText(/Quick Service/i).closest('button');
    expect(quickBtn).toBeDefined();

    fireEvent.click(quickBtn!);
    expect(onSelect).toHaveBeenCalledWith('quick');
  });

  it('handles arrow key keyboard navigation between all three certainty fork options', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    const fullBtn = screen.getByText(/Full Project Build/i).closest('button');
    const quickBtn = screen.getByText(/Quick Service/i).closest('button');
    const diagBtn = screen.getByText(/Start with a 48-Hour Problem Diagnosis/i).closest('button');

    fireEvent.keyDown(fullBtn!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(quickBtn);

    fireEvent.keyDown(quickBtn!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(diagBtn);

    fireEvent.keyDown(diagBtn!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(quickBtn);
  });

  it('triggers onSelectDiagnostic (or fallback handlers) when clicking 48-Hour Problem Diagnosis', () => {
    const onSelect = vi.fn();
    const onStartBrief = vi.fn();
    const onSelectDiagnostic = vi.fn();

    const { rerender } = render(
      <ServiceTypeGate
        onSelectType={onSelect}
        onStartProblemBrief={onStartBrief}
        onSelectDiagnostic={onSelectDiagnostic}
      />
    );

    const diagBtn = screen.getByRole('radio', {
      name: /Start with a 48-Hour Problem Diagnosis/i,
    });
    expect(diagBtn).toBeDefined();
    fireEvent.click(diagBtn);
    expect(onSelectDiagnostic).toHaveBeenCalledTimes(1);
    expect(onStartBrief).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();

    rerender(<ServiceTypeGate onSelectType={onSelect} onStartProblemBrief={onStartBrief} />);
    fireEvent.click(
      screen.getByRole('radio', {
        name: /Start with a 48-Hour Problem Diagnosis/i,
      })
    );
    expect(onStartBrief).toHaveBeenCalledTimes(1);

    rerender(<ServiceTypeGate onSelectType={onSelect} />);
    fireEvent.click(
      screen.getByRole('radio', {
        name: /Start with a 48-Hour Problem Diagnosis/i,
      })
    );
    expect(onSelect).toHaveBeenCalledWith('full');
  });
});
