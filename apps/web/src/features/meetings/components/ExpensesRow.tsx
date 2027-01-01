import { type Abrechnung } from '@gruenerator/contracts';
import { EntryRow, ExpensesThumb, toast } from '@gruenerator/ui';
import { useNavigate } from 'react-router-dom';

import { useDeleteAbrechnung } from '../../reisekosten/api';
import { auszahlung, zeitraum } from '../../reisekosten/utils/abrechnung';
import { eur } from '../../reisekosten/utils/format';
import { messageOf } from '../useMeetings';

/** One claim in the list; `kind` names it where recordings and polls stand next to it. */
export function ExpensesRow({ claim, kind }: { claim: Abrechnung; kind: string | null }) {
  const navigate = useNavigate();
  const remove = useDeleteAbrechnung();
  return (
    <EntryRow
      href={`/reisekosten/${claim.slug}`}
      onNavigate={(href) => void navigate(href)}
      title={claim.titel || 'Ohne Anlass'}
      thumb={<ExpensesThumb />}
      detail={[
        kind,
        zeitraum(claim),
        eur(auszahlung(claim)),
        claim.status === 'eingereicht' ? 'Eingereicht' : 'Entwurf',
      ]}
      onDelete={() =>
        remove.mutate(claim.id, {
          onSuccess: () => toast.success('In den Papierkorb verschoben'),
          onError: (error) => toast.error(messageOf(error)),
        })
      }
    />
  );
}
