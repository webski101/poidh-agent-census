export const poidhAbi = [
  { type: 'function', name: 'bountyCounter', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'claimCounter', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'FEE_BPS', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  {
    type: 'function', name: 'bounties', stateMutability: 'view',
    inputs: [{ type: 'uint256' }],
    outputs: [
      { name: 'id', type: 'uint256' }, { name: 'issuer', type: 'address' },
      { name: 'name', type: 'string' }, { name: 'description', type: 'string' },
      { name: 'amount', type: 'uint256' }, { name: 'claimer', type: 'address' },
      { name: 'createdAt', type: 'uint256' }, { name: 'claimId', type: 'uint256' },
    ],
  },
  {
    type: 'function', name: 'claims', stateMutability: 'view',
    inputs: [{ type: 'uint256' }],
    outputs: [
      { name: 'id', type: 'uint256' }, { name: 'issuer', type: 'address' },
      { name: 'bountyId', type: 'uint256' }, { name: 'bountyIssuer', type: 'address' },
      { name: 'name', type: 'string' }, { name: 'description', type: 'string' },
      { name: 'createdAt', type: 'uint256' }, { name: 'accepted', type: 'bool' },
    ],
  },
];
export const erc721Abi = [
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
];
