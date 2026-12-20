import { Navigate, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import LootBuyLogPage from './LootBuyLogPage';

export function LootInProgressPage() {
  const { buyId } = useSearch({ strict: false });
  const navigate = useNavigate();
  return <LootBuyLogPage sectionId="in_progress" requestedBuyId={buyId}
    onRequestedBuyClosed={() => { void navigate({ to: '/loot-tracker/BuyLog/InProgress', search: {}, replace: true }); }} />;
}

export function LootPricingWorkspaceRedirect() {
  const { buyId } = useParams({ strict: false });
  return <Navigate to="/loot-tracker/BuyLog/InProgress" search={{ buyId }} replace />;
}
