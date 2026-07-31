// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IAuronExternalERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address owner) external view returns (uint256);
}

/// @notice Auron-controlled external swap wrapper.
/// @dev Charges fixed 1.5% before forwarding the net amount to an approved aggregator/router.
contract AuronExternalSwapRouter {
    uint16 public constant FEE_BPS = 150;
    address public owner;
    address public treasury;
    mapping(address => bool) public approvedTargets;
    uint256 private locked;

    error NotOwner();
    error Locked();
    error InvalidAddress();
    error InvalidAmount();
    error TargetNotApproved();
    error SwapFailed();
    error TransferFailed();
    error EthTransferFailed();

    event TargetApproved(address indexed target, bool approved);
    event TreasuryUpdated(address indexed treasury);
    event ExternalRouterFeeCollected(address indexed payer, address indexed currency, uint256 amount);
    event ExternalSwap(address indexed user, address indexed target, address sellToken, address buyToken, uint256 amountIn, uint256 feeAmount, uint256 amountOut);

    modifier onlyOwner(){ if(msg.sender != owner) revert NotOwner(); _; }
    modifier nonReentrant(){ if(locked != 0) revert Locked(); locked = 1; _; locked = 0; }

    constructor(address _treasury){
        if(_treasury == address(0)) revert InvalidAddress();
        owner = msg.sender;
        treasury = _treasury;
    }

    receive() external payable {}

    function feeBps() external pure returns (uint16){ return FEE_BPS; }

    function setTreasury(address next) external onlyOwner {
        if(next == address(0)) revert InvalidAddress();
        treasury = next;
        emit TreasuryUpdated(next);
    }

    function setApprovedTarget(address target, bool approved) external onlyOwner {
        if(target == address(0)) revert InvalidAddress();
        approvedTargets[target] = approved;
        emit TargetApproved(target, approved);
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        if(nextOwner == address(0)) revert InvalidAddress();
        owner = nextOwner;
    }

    /// @notice Swap native ETH through an approved external router/aggregator.
    /// @param target Approved aggregator/router contract.
    /// @param buyToken Token expected by user. Use address(0) for native output.
    /// @param minBuyAmount Minimum increase in user's buyToken/native balance.
    /// @param swapData Calldata built by the aggregator for this wrapper as taker.
    function swapExactETH(address target, address buyToken, uint256 minBuyAmount, bytes calldata swapData) external payable nonReentrant returns (uint256 out) {
        if(!approvedTargets[target]) revert TargetNotApproved();
        if(msg.value == 0) revert InvalidAmount();
        uint256 fee = (msg.value * FEE_BPS) / 10000;
        uint256 net = msg.value - fee;
        if(net == 0) revert InvalidAmount();
        _safeTransferETH(treasury, fee);
        emit ExternalRouterFeeCollected(msg.sender, address(0), fee);

        uint256 beforeBal = _balanceOf(buyToken, address(this));
        (bool ok,) = target.call{value: net}(swapData);
        if(!ok) revert SwapFailed();
        out = _balanceOf(buyToken, address(this)) - beforeBal;
        if(out < minBuyAmount) revert SwapFailed();
        _payout(buyToken, msg.sender, out);
        emit ExternalSwap(msg.sender, target, address(0), buyToken, msg.value, fee, out);
    }

    /// @notice Swap ERC20 through an approved external router/aggregator.
    /// @param sellToken Token paid by user.
    /// @param buyToken Token expected by user. Use address(0) for native output.
    /// @param amountIn Gross amount pulled from user.
    /// @param minBuyAmount Minimum increase in user's buyToken/native balance.
    /// @param allowanceTarget Contract that should receive sellToken allowance.
    /// @param target Approved aggregator/router contract to call.
    /// @param swapData Calldata built by the aggregator for this wrapper as taker.
    function swapExactToken(address sellToken, address buyToken, uint256 amountIn, uint256 minBuyAmount, address allowanceTarget, address target, bytes calldata swapData) external nonReentrant returns (uint256 out) {
        if(sellToken == address(0) || allowanceTarget == address(0)) revert InvalidAddress();
        if(!approvedTargets[target]) revert TargetNotApproved();
        if(amountIn == 0) revert InvalidAmount();
        _safeTransferFrom(sellToken, msg.sender, address(this), amountIn);
        uint256 fee = (amountIn * FEE_BPS) / 10000;
        uint256 net = amountIn - fee;
        if(net == 0) revert InvalidAmount();
        _safeTransfer(sellToken, treasury, fee);
        emit ExternalRouterFeeCollected(msg.sender, sellToken, fee);

        _forceApprove(sellToken, allowanceTarget, 0);
        _forceApprove(sellToken, allowanceTarget, net);
        uint256 beforeBal = _balanceOf(buyToken, address(this));
        (bool ok,) = target.call(swapData);
        _forceApprove(sellToken, allowanceTarget, 0);
        if(!ok) revert SwapFailed();
        out = _balanceOf(buyToken, address(this)) - beforeBal;
        if(out < minBuyAmount) revert SwapFailed();
        _payout(buyToken, msg.sender, out);
        emit ExternalSwap(msg.sender, target, sellToken, buyToken, amountIn, fee, out);
    }

    function _balanceOf(address token, address who) internal view returns (uint256){ return token == address(0) ? who.balance : IAuronExternalERC20(token).balanceOf(who); }
    function _payout(address token, address to, uint256 amount) internal { if(amount == 0) return; if(token == address(0)) _safeTransferETH(to, amount); else _safeTransfer(token, to, amount); }
    function _safeTransfer(address token, address to, uint256 amount) internal { (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IAuronExternalERC20.transfer.selector, to, amount)); if(!ok || (data.length != 0 && !abi.decode(data,(bool)))) revert TransferFailed(); }
    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal { (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IAuronExternalERC20.transferFrom.selector, from, to, amount)); if(!ok || (data.length != 0 && !abi.decode(data,(bool)))) revert TransferFailed(); }
    function _forceApprove(address token, address spender, uint256 amount) internal { (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IAuronExternalERC20.approve.selector, spender, amount)); if(!ok || (data.length != 0 && !abi.decode(data,(bool)))) revert TransferFailed(); }
    function _safeTransferETH(address to, uint256 amount) internal { (bool ok,) = to.call{value: amount}(""); if(!ok) revert EthTransferFailed(); }
}
