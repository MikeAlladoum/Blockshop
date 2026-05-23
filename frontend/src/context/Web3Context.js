import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ethers } from 'ethers';
import { connectWallet, shortenAddress, blockchainAPI } from '../utils/api';
import toast from 'react-hot-toast';

// Import ABIs directly (bundled with app, always available)
import MarketplaceABI from '../contracts/BlockShopMarketplace.json';
import TokenABI from '../contracts/BlockShopToken.json';

// ─── Hardhat Local Network ──────────────────────────────────────────────────
const GANACHE_CHAIN_ID    = 31337;
const GANACHE_CHAIN_ID_HEX = '0x7a69';  // 31337 in hex
const GANACHE_RPC_URL     = 'http://127.0.0.1:8545';
const GANACHE_CHAIN_NAME  = 'Hardhat Local';

// ─── DEVELOPMENT MODE: Test accounts for Hardhat (without MetaMask) ─────────
// These are the pre-funded test accounts in Hardhat's deterministic setup
const DEV_TEST_ACCOUNTS = [
  { 
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    privateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    label: 'Account #0 (Seller/Deployer)' 
  },
  { 
    address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
    privateKey: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
    label: 'Account #1' 
  },
  { 
    address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
    privateKey: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
    label: 'Account #2 (Buyer - 11000 ETH)' 
  },
];

const DEV_MODE = process.env.REACT_APP_DEV_MODE === 'true';

const Web3Context = createContext(null);

export function Web3Provider({ children }) {
  const [account, setAccount]       = useState(null);
  const [balance, setBalance]       = useState('0');
  const [bstBalance, setBstBalance] = useState('0');
  const [network, setNetwork]       = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [deployment, setDeployment] = useState(null);
  const [blockchainOnline, setBlockchainOnline] = useState(false);

  // Load deployment info from backend
  const loadDeployment = useCallback(async () => {
    try {
      const res = await blockchainAPI.getInfo();
      setDeployment(res.data.deployment);
      setBlockchainOnline(res.data.connected);
    } catch {}
  }, []);

  useEffect(() => { loadDeployment(); }, [loadDeployment]);

  // ── Fetch ETH balance directly from Ganache RPC ──────────────────────────
  const fetchEthBalance = useCallback(async (addr) => {
    if (!addr) return '0';
    try {
      // First try MetaMask BrowserProvider (works when MetaMask is on Ganache)
      if (window.ethereum) {
        const provider = new ethers.BrowserProvider(window.ethereum);
        const bal = await provider.getBalance(addr);
        return ethers.formatEther(bal);
      }
      // Fallback: query Ganache directly
      const provider = new ethers.JsonRpcProvider(GANACHE_RPC_URL);
      const bal = await provider.getBalance(addr);
      return ethers.formatEther(bal);
    } catch {
      // Final fallback: eth_getBalance via raw RPC
      try {
        const provider = new ethers.JsonRpcProvider(GANACHE_RPC_URL);
        const bal = await provider.getBalance(addr);
        return ethers.formatEther(bal);
      } catch {
        return '0';
      }
    }
  }, []);

  // Restore account from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('blockshop_account');
    if (saved && window.ethereum) {
      window.ethereum.request({ method: 'eth_accounts' }).then(accounts => {
        if (accounts[0] && accounts[0].toLowerCase() === saved.toLowerCase()) {
          setAccount(accounts[0]);
        }
      }).catch(() => {});
    }
  }, []);

  // Fetch balances when account changes
  useEffect(() => {
    if (!account) { setBalance('0'); setBstBalance('0'); return; }

    // Fetch ETH balance with retry
    const fetchBal = async () => {
      const bal = await fetchEthBalance(account);
      setBalance(bal);
    };
    fetchBal();

    // Poll balance every 5 seconds so it stays fresh
    const interval = setInterval(fetchBal, 5000);

    // Fetch BST token balance
    blockchainAPI.getToken(account)
      .then(r => setBstBalance(r.data.balance || '0'))
      .catch(() => {});

    return () => clearInterval(interval);
  }, [account, fetchEthBalance]);

  // MetaMask event listeners
  useEffect(() => {
    if (!window.ethereum) return;
    
    const onAccountsChanged = (accounts) => {
      // Account was disconnected
      if (accounts.length === 0) {
        disconnect();
        toast.error('MetaMask account disconnected');
      } else {
        const newAccount = accounts[0];
        // Only update if account actually changed
        if (account && account.toLowerCase() !== newAccount.toLowerCase()) {
          setAccount(newAccount);
          localStorage.setItem('blockshop_account', newAccount);
          toast.success(`Switched to: ${newAccount.slice(0, 6)}...${newAccount.slice(-4)}`);
        } else if (!account) {
          // First connection after page load
          setAccount(newAccount);
          localStorage.setItem('blockshop_account', newAccount);
        }
      }
    };
    
    const onChainChanged = () => {
      toast.loading('Network changed. Reloading…');
      setTimeout(() => window.location.reload(), 1000);
    };
    
    window.ethereum.on('accountsChanged', onAccountsChanged);
    window.ethereum.on('chainChanged', onChainChanged);
    
    return () => {
      window.ethereum.removeListener('accountsChanged', onAccountsChanged);
      window.ethereum.removeListener('chainChanged', onChainChanged);
    };
  }, [account]);

  // ── Switch MetaMask to Ganache ────────────────────────────────────────────
  const switchToLocalNetwork = useCallback(async () => {
    if (!window.ethereum) {
      toast.error('MetaMask not detected!');
      return;
    }
    try {
      // Try switching first (works if chain already added)
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: GANACHE_CHAIN_ID_HEX }],
      });
    } catch (switchErr) {
      // Chain not added yet → add it
      if (switchErr.code === 4902 || switchErr.code === -32603) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: GANACHE_CHAIN_ID_HEX,
              chainName: GANACHE_CHAIN_NAME,
              nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
              rpcUrls: [GANACHE_RPC_URL],
            }],
          });
        } catch (addErr) {
          toast.error('Could not add Ganache network: ' + addErr.message);
        }
      } else {
        toast.error('Could not switch network: ' + switchErr.message);
      }
    }
  }, []);

  const connect = async () => {
    console.log('🔗 [Web3Context.connect] Starting wallet connection');

    if (!window.ethereum) {
      console.warn('⚠️ [Web3Context.connect] MetaMask not detected');
      
      // ─ DEVELOPMENT MODE: Use test wallet from Hardhat ─────────────────────
      if (DEV_MODE || process.env.NODE_ENV === 'development') {
        console.log('💡 [Web3Context.connect] DEV MODE ACTIVE: Using Hardhat test account #2 (Buyer)');
        
        try {
          // Use test account #2 (Buyer with 11000 ETH)
          const testAccount = DEV_TEST_ACCOUNTS[2];
          console.log('🔑 [Web3Context.connect] Connecting with:', testAccount.label);
          
          // Create a wallet connected to Hardhat RPC
          const provider = new ethers.JsonRpcProvider(GANACHE_RPC_URL);
          const wallet = new ethers.Wallet(testAccount.privateKey, provider);
          
          const addr = wallet.address;
          console.log('✅ [Web3Context.connect] Account connected:', addr);
          
          setAccount(addr);
          localStorage.setItem('blockshop_account', addr);
          localStorage.setItem('blockshop_dev_mode', 'true');
          
          setNetwork({ name: GANACHE_CHAIN_NAME, chainId: GANACHE_CHAIN_ID });
          
          // Fetch balance
          const bal = await provider.getBalance(addr);
          const balEth = ethers.formatEther(bal);
          console.log('💰 [Web3Context.connect] Account balance:', balEth, 'ETH');
          setBalance(balEth);
          
          toast.success(`🔧 DEV MODE: Connected Account #2\n${shortenAddress(addr)}`);
          loadDeployment();
          
          console.log('✅ [Web3Context.connect] Dev mode connection complete');
          return;
        } catch (devErr) {
          console.error('❌ [Web3Context.connect] Dev mode connection failed:', devErr.message);
          toast.error('Dev mode fallback failed: ' + devErr.message);
          return;
        }
      }
      
      // ─ PRODUCTION: Require MetaMask ──────────────────────────────────────
      console.error('❌ [Web3Context.connect] MetaMask not detected - PRODUCTION MODE');
      toast.error('MetaMask not detected! Please install MetaMask.', { duration: 5000 });
      window.open('https://metamask.io/download/', '_blank');
      return;
    }

    setConnecting(true);
    try {
      console.log('📡 [Web3Context.connect] Checking current network');
      // Ensure we're on Ganache before connecting
      const provider = new ethers.BrowserProvider(window.ethereum);
      const net = await provider.getNetwork();
      console.log('📡 [Web3Context.connect] Current network:', {
        chainId: Number(net.chainId),
        name: net.name,
      });

      if (Number(net.chainId) !== GANACHE_CHAIN_ID) {
        console.log('🔄 [Web3Context.connect] Switching to Hardhat network (31337)');
        toast('Switching to Hardhat Local network…', { icon: '🔄' });
        await switchToLocalNetwork();
      }

      console.log('🔑 [Web3Context.connect] Requesting wallet access');
      const addr = await connectWallet();
      console.log('✅ [Web3Context.connect] Account connected:', addr);

      setAccount(addr);
      localStorage.setItem('blockshop_account', addr);

      // Re-create provider after possible network switch
      const updatedProvider = new ethers.BrowserProvider(window.ethereum);
      const updatedNet = await updatedProvider.getNetwork();
      setNetwork({ name: GANACHE_CHAIN_NAME, chainId: Number(updatedNet.chainId) });

      // Fetch balance directly
      const bal = await updatedProvider.getBalance(addr);
      const balEth = ethers.formatEther(bal);
      console.log('💰 [Web3Context.connect] Account balance:', balEth, 'ETH');
      setBalance(balEth);

      toast.success(`Connected: ${shortenAddress(addr)}`);
      loadDeployment();

      console.log('✅ [Web3Context.connect] Connection complete');
    } catch (err) {
      console.error('❌ [Web3Context.connect] Connection failed:', {
        code: err.code,
        message: err.message,
      });
      if (err.code !== 4001) toast.error(err.message || 'Connection failed');
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    setAccount(null);
    setBalance('0');
    setBstBalance('0');
    localStorage.removeItem('blockshop_account');
    toast.success('Wallet disconnected');
  };

  const getSigner = async () => {
    // ─ DEVELOPMENT MODE: Use test wallet from Hardhat ─────────────────────
    if (!window.ethereum && (DEV_MODE || process.env.NODE_ENV === 'development')) {
      console.log('🔧 [getSigner] DEV MODE: Using Hardhat test wallet');
      const provider = new ethers.JsonRpcProvider(GANACHE_RPC_URL);
      
      // Use the test account that was connected (Account #2 - Buyer)
      const testAccount = DEV_TEST_ACCOUNTS[2];
      const wallet = new ethers.Wallet(testAccount.privateKey, provider);
      console.log('🔑 [getSigner] Returning test wallet for:', wallet.address);
      return wallet;
    }
    
    // ─ PRODUCTION MODE: Use MetaMask ─────────────────────────────────────
    if (!window.ethereum) throw new Error('MetaMask not found');
    const provider = new ethers.BrowserProvider(window.ethereum);
    return provider.getSigner();
  };

  const getMarketplace = async () => {
    const addr = deployment?.contracts?.BlockShopMarketplace?.address;
    if (!addr) throw new Error('Marketplace contract not deployed yet. Run: cd blockchain && npx hardhat run scripts/deploy.js --network ganache');
    const signer = await getSigner();
    return new ethers.Contract(addr, MarketplaceABI, signer);
  };

  const getToken = async () => {
    const addr = deployment?.contracts?.BlockShopToken?.address;
    if (!addr) throw new Error('Token contract not deployed yet.');
    const signer = await getSigner();
    return new ethers.Contract(addr, TokenABI, signer);
  };

  return (
    <Web3Context.Provider value={{
      account, balance, bstBalance, network, connecting,
      deployment, blockchainOnline,
      connect, disconnect, getSigner, getMarketplace, getToken,
      switchToLocalNetwork, loadDeployment,
      ganacheChainId: GANACHE_CHAIN_ID,
      ganacheRpcUrl: GANACHE_RPC_URL,
    }}>
      {children}
    </Web3Context.Provider>
  );
}

export const useWeb3 = () => {
  const ctx = useContext(Web3Context);
  if (!ctx) throw new Error('useWeb3 must be used inside Web3Provider');
  return ctx;
};
