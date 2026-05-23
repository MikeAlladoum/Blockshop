const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');

let provider = null;
let marketplaceContract = null;
let tokenContract = null;
let deploymentData = null;
let isConnected = false;

function loadDeployment() {
  const p = path.join(__dirname, 'deployment.json');
  if (fs.existsSync(p)) {
    deploymentData = JSON.parse(fs.readFileSync(p));
    return deploymentData;
  }
  return null;
}

function loadABI(name) {
  const p = path.join(__dirname, 'abis', `${name}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p)) : [];
}

async function initBlockchain() {
  try {
    const dep = loadDeployment();
    if (!dep) { console.warn('⚠️  No deployment.json — running in MOCK mode'); return false; }

    provider = new ethers.JsonRpcProvider(process.env.ETH_RPC_URL || 'http://127.0.0.1:8545');
    
    // Test blockchain connection with timeout - but don't block startup
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Blockchain not ready')), 3000)
    );
    
    try {
      const network = await Promise.race([provider.getNetwork(), timeoutPromise]);
      const mABI = loadABI('BlockShopMarketplace');
      const tABI = loadABI('BlockShopToken');

      if (mABI.length) {
        marketplaceContract = new ethers.Contract(dep.contracts.BlockShopMarketplace.address, mABI, provider);
      }
      if (tABI.length) {
        tokenContract = new ethers.Contract(dep.contracts.BlockShopToken.address, tABI, provider);
      }

      isConnected = true;
      console.log('✅ Blockchain connected');
      console.log('   Network    :', network.name);
      console.log('   ChainId    :', network.chainId.toString());
      console.log('   Marketplace:', dep.contracts.BlockShopMarketplace.address);
      console.log('   BST Token  :', dep.contracts.BlockShopToken.address);
    } catch (err) {
      console.warn('⚠️  Blockchain not responding - MOCK mode active');
      console.warn('   Reason:', err.message);
      console.warn('   Make sure: npx hardhat node is running on 127.0.0.1:8545');
      isConnected = false;
      // Still load ABIs for contract interface but don't execute calls
    }
    
    return true; // Server can start even if blockchain isn't ready
  } catch (err) {
    console.warn('⚠️  Blockchain initialization error:', err.message);
    return false;
  }
}

const getProvider    = () => provider;
const getMarketplace = () => marketplaceContract;
const getToken       = () => tokenContract;
const getDeployment  = () => deploymentData || loadDeployment();
const getIsConnected = () => isConnected;

module.exports = { initBlockchain, getProvider, getMarketplace, getToken, getDeployment, getIsConnected };
