export function buildTransferBidAction(managerId, formValues = {}) {
  const buyerTeamId = String(managerId || '').trim();
  if (!buyerTeamId) throw new Error('Manager muss ausgewählt sein.');

  const sellerTeamId = String(formValues.sellerTeamId || '').trim();
  const playerId = String(formValues.playerId || '').trim();
  if (!sellerTeamId) throw new Error('Bitte einen Zielverein auswählen.');
  if (!playerId) throw new Error('Bitte einen Spieler auswählen.');

  const fee = Number(formValues.fee);
  const salary = Number(formValues.salary);
  if (!Number.isFinite(fee) || fee < 0) throw new Error('Bitte eine gültige Ablösesumme angeben.');
  if (!Number.isFinite(salary) || salary <= 0) throw new Error('Bitte ein gültiges Jahresgehalt angeben.');

  const promisedRole = String(formValues.promisedRole || '').trim();
  if (!promisedRole) throw new Error('Bitte eine Kaderrolle auswählen.');

  return {
    type: 'TRANSFER_BID',
    buyerTeamId,
    sellerTeamId,
    playerId,
    fee,
    salary,
    promisedRole,
  };
}
