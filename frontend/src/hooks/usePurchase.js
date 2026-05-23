import { useState } from 'react';
import { ethers } from 'ethers';
import toast from 'react-hot-toast';
import { useWeb3 } from '../context/Web3Context';

/**
 * Professional Web3 Purchase Hook
 * Handles on-chain product purchases with proper state management
 */
export const usePurchase = () => {
  const { account, connect, getMarketplace, blockchainOnline } = useWeb3();
  const [buying, setBuying] = useState(false);
  const [lastTx, setLastTx] = useState(null);

  const placeOrder = async (productId, quantity, shippingAddress, priceWei) => {
    // ─ Validations ─────────────────────────────────────────────────────
    console.log('💳 [placeOrder] Starting transaction flow', {
      productId,
      quantity,
      shippingAddress: shippingAddress?.slice(0, 20) + '...',
      priceWei,
      account,
      blockchainOnline,
    });

    if (!account) {
      console.warn('❌ [placeOrder] No account connected');
      toast.error('Wallet not connected');
      await connect();
      return null;
    }

    if (!blockchainOnline) {
      console.warn('❌ [placeOrder] Blockchain is offline');
      toast.error('Blockchain not connected. Start Hardhat to buy on-chain.', { duration: 5000 });
      return null;
    }

    if (!shippingAddress?.trim()) {
      console.warn('❌ [placeOrder] Missing shipping address');
      toast.error('Please enter a shipping address');
      return null;
    }

    if (quantity <= 0) {
      console.warn('❌ [placeOrder] Invalid quantity:', quantity);
      toast.error('Quantity must be greater than 0');
      return null;
    }

    // ─ Transaction ─────────────────────────────────────────────────────
    setBuying(true);
    const toastId = toast.loading('🔄 Initiating purchase…');

    try {
      console.log('📦 [placeOrder] Getting marketplace contract');
      // Get contract with signer
      const contract = await getMarketplace();
      const totalCost = ethers.toBigInt(priceWei) * ethers.toBigInt(quantity);

      console.log('💰 [placeOrder] Transaction details', {
        productId,
        quantity,
        totalCostWei: totalCost.toString(),
        totalCostEth: ethers.formatEther(totalCost),
        shippingAddress,
      });

      // Send transaction
      console.log('🚀 [placeOrder] Sending transaction to MetaMask');
      const tx = await contract.placeOrder(productId, quantity, shippingAddress, {
        value: totalCost,
      });

      console.log('✅ [placeOrder] Transaction sent, hash:', tx.hash);
      toast.loading(
        `📤 Transaction sent:\n${tx.hash.slice(0, 12)}…`,
        { id: toastId }
      );

      // Wait for confirmation
      console.log('⏳ [placeOrder] Waiting for confirmation');
      const receipt = await tx.wait();

      if (!receipt) {
        throw new Error('Transaction failed: no receipt');
      }

      console.log('✅ [placeOrder] Transaction confirmed', {
        hash: receipt.hash,
        blockNumber: receipt.blockNumber,
        status: receipt.status,
      });

      // ✅ Success
      setLastTx(receipt.hash);
      toast.success(
        `✅ Order placed on-chain!\nTx: ${receipt.hash.slice(0, 12)}…`,
        { id: toastId, duration: 8000 }
      );

      return {
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        success: true,
      };
    } catch (err) {
      // ❌ Error handling
      console.error('❌ [placeOrder] Transaction failed', {
        errorCode: err.code,
        errorMessage: err.message,
        errorReason: err.reason,
        fullError: err,
      });

      let errorMsg = 'Transaction failed';

      if (err.code === 'ACTION_REJECTED' || err.code === 4001) {
        errorMsg = 'Transaction rejected by user';
      } else if (err.reason) {
        errorMsg = err.reason;
      } else if (err.message) {
        errorMsg = err.message;
      }

      // Truncate long error messages
      const displayMsg =
        errorMsg.length > 80 ? errorMsg.slice(0, 80) + '…' : errorMsg;

      toast.error(displayMsg, { id: toastId });
      console.error('Purchase error details:', err);

      return null;
    } finally {
      setBuying(false);
    }
  };

  return {
    placeOrder,
    buying,
    lastTx,
    setLastTx,
    account,
    blockchainOnline,
  };
};
