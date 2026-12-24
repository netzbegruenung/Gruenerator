import { OverviewCard as BaseOverviewCard, type OverviewCardProps } from '@gruenerator/ui';
import { useNavigate } from 'react-router-dom';

/** `OverviewCard` aus `@gruenerator/ui`, die im Router navigiert. */
export function OverviewCard(props: Omit<OverviewCardProps, 'onNavigate'>) {
  const navigate = useNavigate();
  return <BaseOverviewCard {...props} onNavigate={(href) => void navigate(href)} />;
}
