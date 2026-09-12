// Helpers for pricing a trade's gas cost in terms of the base token being
// traded, so profitability checks can be net of gas rather than just
// comparing the raw amounts swapped.

const ROUTER_ABI = ['function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory amounts)'];

// Converts a gas cost denominated in the chain's native currency (wei) into
// an equivalent amount of `token`, using the DEX's own live price via
// getAmountsOut. Returns null if it can't be priced (e.g. no direct pair) -
// callers should treat that as "unknown, don't assume it's covered".
const convertGasCostToToken = async (ethers, config, routerAddress, gasCostWei, token) => {
  if (token.toLowerCase() === config.nativeWrappedToken.toLowerCase()) {
    return gasCostWei;
  }
  try {
    const router = new ethers.Contract(routerAddress, ROUTER_ABI, ethers.provider);
    const amounts = await router.getAmountsOut(gasCostWei, [config.nativeWrappedToken, token]);
    return amounts[amounts.length - 1];
  } catch (e) {
    return null;
  }
};

module.exports = { convertGasCostToToken };
