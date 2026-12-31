import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BuyStatusIndicator } from './BuyStatusIndicator';
import { buyLogSections,buyStatusLabel } from '../utils/buyStages';

describe('buy status indicator', () => {
  it.each(buyLogSections)('explains $title in a clearly labelled status panel', (section) => {
    render(<BuyStatusIndicator stage={section.id} />);
    expect(screen.getByRole('heading', { name: `Buy Status: ${buyStatusLabel(section.id)}` })).toBeInTheDocument();
    expect(screen.getByText(section.description)).toBeInTheDocument();
  });
  it('marks pricing as the current step without implying a percentage of time', () => {
    render(<BuyStatusIndicator stage="in_progress" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 2 of 4: In Progress');
    expect(screen.getByRole('progressbar').children).toHaveLength(4);
    expect(screen.getByText('In Progress', { selector: 'li' })).toHaveAttribute('aria-current', 'step');
  });
  it('labels an accepted but unpriced buy Not Started', () => {
    render(<BuyStatusIndicator stage="needs_pricing" acceptedBy="Nicole" />);
    expect(screen.getByRole('heading', { name: 'Buy Status: Not Started' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 1 of 4: Not Started');
  });
  it('identifies the intake employee', () => {
    render(<BuyStatusIndicator stage="in_progress" acceptedBy="Nicole" />);
    expect(screen.getByText('Accepted by: Nicole')).toBeInTheDocument();
  });
  it('shows cancellation as stopped rather than completed progress', () => {
    render(<BuyStatusIndicator stage="cancelled" />);
    expect(screen.getByText('Workflow stopped')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
