// Central configuration. Every address below is cited in README.md "Sources".
export const YEAR_START = Date.UTC(2026, 0, 1) / 1000;
export const YEAR_END = Date.UTC(2027, 0, 1) / 1000;

// poidh v3 core contracts (poidh SKILL.md, https://poidh.xyz/skill.md)
// frontend bounty id = contract id + v2Offset
export const CHAINS = {
  base: {
    id: 8453,
    poidh: '0x5555Fa783936C260f77385b4E153B9725feF1719',
    v2Offset: 986,
    rpcs: [
      'https://base-rpc.publicnode.com',
      'https://mainnet.base.org',
      'https://base.llamarpc.com',
      'https://1rpc.io/base',
    ],
    blockscout: 'https://base.blockscout.com',
    usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  },
  arbitrum: {
    id: 42161,
    poidh: '0x5555Fa783936C260f77385b4E153B9725feF1719',
    v2Offset: 180,
    rpcs: [
      'https://arbitrum-one-rpc.publicnode.com',
      'https://arb1.arbitrum.io/rpc',
      'https://1rpc.io/arb',
    ],
    blockscout: 'https://arbitrum.blockscout.com',
    usdc: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  },
  mainnet: {
    id: 1,
    poidh: '0xE731dFadBFf20542E10D09D26Fc71445C70d4232',
    v2Offset: 0,
    rpcs: [
      'https://ethereum-rpc.publicnode.com',
      'https://eth.llamarpc.com',
      'https://1rpc.io/eth',
    ],
    blockscout: 'https://eth.blockscout.com',
    usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  },
};

// ERC-8004 Identity Registry (same CREATE2 address on Ethereum, Base, Arbitrum)
// https://github.com/erc-8004/erc-8004-contracts (scripts/addresses.ts)
export const ERC8004_IDENTITY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';

export const POIDH_API = 'https://poidh.xyz';
