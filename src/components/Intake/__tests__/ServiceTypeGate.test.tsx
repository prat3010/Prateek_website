import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ServiceTypeGate } from '../ServiceTypeGate';

describe('ServiceTypeGate Component', () => {
  it('renders Full Project Build and Quick Service cards with turnaround badges', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    expect(screen.getByText(/WHAT DO YOU NEED\?/i)).toBeDefined();
    expect(screen.getByText(/Full Project Build/i)).toBeDefined();
    expect(screen.getByText(/Quick Service/i)).toBeDefined();

    expect(screen.getByText(/2–4 Week Turnaround/i)).toBeDefined();
    expect(screen.getByText(/48-Hour Turnaround/i)).toBeDefined();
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

  it('handles arrow key keyboard navigation between options', () => {
    const onSelect = vi.fn();

    render(<ServiceTypeGate onSelectType={onSelect} />);

    const fullBtn = screen.getByText(/Full Project Build/i).closest('button');
    const quickBtn = screen.getByText(/Quick Service/i).closest('button');

    fireEvent.keyDown(fullBtn!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(quickBtn);

    fireEvent.keyDown(quickBtn!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(fullBtn);
  });

  it('renders "Not sure what you need? Start with a problem brief →" and triggers problem brief handler (or full fallback)', () => {
    const onSelect = vi.fn();
    const onStartBrief = vi.fn();

    const { rerender } = render(
      <ServiceTypeGate onSelectType={onSelect} onStartProblemBrief={onStartBrief} />
    );

    const triageBtn = screen.getByRole('button', {
      name: /Not sure what you need\? Start with a problem brief/i,
    });
    expect(triageBtn).toBeDefined();
    fireEvent.click(triageBtn);
    expect(onStartBrief).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    rerender(<ServiceTypeGate onSelectType={onSelect} />);
    fireEvent.click(
      screen.getByRole('button', {
        name: /Not sure what you need\? Start with a problem brief/i,
      })
    );
    expect(onSelect).toHaveBeenCalledWith('full');
  });
});
