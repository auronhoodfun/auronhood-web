// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Callback exposed by the factory while a token is being deployed.
/// The token constructor has no arguments, so its CREATE2 creation bytecode is fixed.
interface IAuronhoodParametersV20 {
    function auronhoodParameters()
        external
        view
        returns (
            uint8 version,
            string memory name_,
            string memory symbol_,
            address initialAdmin,
            uint8 decimals_
        );
}

/// @title AuronhoodTokenV20
/// @notice Self-contained ERC20 used by AuronhoodFactoryV20.
contract AuronhoodTokenV20 {
    // ---------------------------------------------------------------------
    // ERC20 events
    // ---------------------------------------------------------------------

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    // ---------------------------------------------------------------------
    // Role events (OZ-compatible shape)
    // ---------------------------------------------------------------------

    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);

    // ---------------------------------------------------------------------
    // Auron metadata/cap events
    // ---------------------------------------------------------------------

    event SupplyCapUpdated(uint256 previousCap, uint256 newCap);
    event ContractURIUpdated(string uri);
    event ExtraMetadataUpdated(string indexed key, string value);

    // ---------------------------------------------------------------------
    // Exact role constants
    // ---------------------------------------------------------------------

    bytes32 public constant DEFAULT_ADMIN_ROLE = bytes32(0);
    bytes32 public constant MINT_ROLE = keccak256("MINT_ROLE");
    bytes32 public constant BURN_ROLE = keccak256("BURN_ROLE");
    bytes32 public constant METADATA_ROLE = keccak256("METADATA_ROLE");

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error ZeroAddress();
    error AccessControlUnauthorizedAccount(address account, bytes32 neededRole);
    error AccessControlBadConfirmation();
    error LastAdminMustUseRenounceLastAdmin();
    error NotFinalAdmin();
    error SupplyCapExceeded(uint256 cap, uint256 requestedSupply);
    error SupplyCapBelowCurrentSupply(uint256 currentSupply, uint256 requestedCap);
    error ERC20InsufficientBalance(address account, uint256 balance, uint256 needed);
    error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed);

    // ---------------------------------------------------------------------
    // ERC20 storage
    // ---------------------------------------------------------------------

    string private _name;
    string private _symbol;
    uint8 private _decimals;
    uint256 private _totalSupply;

    mapping(address => uint256) private _balances;
    mapping(address => mapping(address => uint256)) private _allowances;

    // ---------------------------------------------------------------------
    // Role storage
    // ---------------------------------------------------------------------

    mapping(bytes32 => mapping(address => bool)) private _roles;
    uint256 private _defaultAdminCount;

    // ---------------------------------------------------------------------
    // Auron storage
    // ---------------------------------------------------------------------

    address public immutable factory;
    uint256 public supplyCap;
    string public contractURI;
    mapping(string => string) private _extraMetadata;

    // ---------------------------------------------------------------------
    // Constructor: NO arguments by design
    // ---------------------------------------------------------------------

    constructor() payable {
        factory = msg.sender;

        (
            uint8 version,
            string memory name_,
            string memory symbol_,
            address initialAdmin,
            uint8 decimals_
        ) = IAuronhoodParametersV20(msg.sender).auronhoodParameters();

        require(version == 1, "BAD_ASSET_VERSION");
        require(bytes(name_).length >= 1 && bytes(name_).length <= 120, "BAD_ASSET_NAME");
        require(bytes(symbol_).length >= 1 && bytes(symbol_).length <= 24, "BAD_ASSET_SYMBOL");
        require(initialAdmin != address(0), "ZERO_ADMIN");
        require(decimals_ >= 6 && decimals_ <= 18, "BAD_DECIMALS");

        _name = name_;
        _symbol = symbol_;
        _decimals = decimals_;

        // The orchestrator/caller is the permanent initial admin.
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);

        // The factory is a temporary admin so it can execute initCalls.
        if (msg.sender != initialAdmin) {
            _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        }
    }

    // ---------------------------------------------------------------------
    // ERC20 metadata and state
    // ---------------------------------------------------------------------

    function name() external view returns (string memory) {
        return _name;
    }

    function symbol() external view returns (string memory) {
        return _symbol;
    }

    function decimals() external view returns (uint8) {
        return _decimals;
    }

    function totalSupply() external view returns (uint256) {
        return _totalSupply;
    }

    function balanceOf(address account) external view returns (uint256) {
        return _balances[account];
    }

    function allowance(address owner, address spender) external view returns (uint256) {
        return _allowances[owner][spender];
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        if (spender == address(0)) revert ZeroAddress();
        _allowances[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 currentAllowance = _allowances[from][msg.sender];
        if (currentAllowance != type(uint256).max) {
            if (currentAllowance < amount) {
                revert ERC20InsufficientAllowance(msg.sender, currentAllowance, amount);
            }
            unchecked {
                _allowances[from][msg.sender] = currentAllowance - amount;
            }
            emit Approval(from, msg.sender, _allowances[from][msg.sender]);
        }

        _transfer(from, to, amount);
        return true;
    }

    // ---------------------------------------------------------------------
    // Mint / burn / cap
    // ---------------------------------------------------------------------

    /// @notice Mint tokens. Caller must hold MINT_ROLE and the cap is enforced.
    function mint(address to, uint256 amount) external onlyRole(MINT_ROLE) {
        if (to == address(0)) revert ZeroAddress();

        uint256 newSupply = _totalSupply + amount;
        if (newSupply > supplyCap) {
            revert SupplyCapExceeded(supplyCap, newSupply);
        }

        _totalSupply = newSupply;
        _balances[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    /// @notice Burn the caller's own balance. Caller must hold BURN_ROLE.
    function burn(uint256 amount) external onlyRole(BURN_ROLE) {
        uint256 balance = _balances[msg.sender];
        if (balance < amount) {
            revert ERC20InsufficientBalance(msg.sender, balance, amount);
        }

        unchecked {
            _balances[msg.sender] = balance - amount;
            _totalSupply -= amount;
        }

        emit Transfer(msg.sender, address(0), amount);
    }

    /// @notice Set or update the hard supply cap.
    function updateSupplyCap(uint256 newCap) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newCap < _totalSupply) {
            revert SupplyCapBelowCurrentSupply(_totalSupply, newCap);
        }

        uint256 previousCap = supplyCap;
        supplyCap = newCap;
        emit SupplyCapUpdated(previousCap, newCap);
    }

    // ---------------------------------------------------------------------
    // Auron metadata
    // ---------------------------------------------------------------------

    function updateContractURI(string calldata uri) external onlyRole(METADATA_ROLE) {
        contractURI = uri;
        emit ContractURIUpdated(uri);
    }

    function updateExtraMetadata(string calldata key, string calldata val) external onlyRole(METADATA_ROLE) {
        _extraMetadata[key] = val;
        emit ExtraMetadataUpdated(key, val);
    }

    function extraMetadata(string calldata key) external view returns (string memory) {
        return _extraMetadata[key];
    }

    // ---------------------------------------------------------------------
    // Role system
    // ---------------------------------------------------------------------

    modifier onlyRole(bytes32 role) {
        if (!_roles[role][msg.sender]) {
            revert AccessControlUnauthorizedAccount(msg.sender, role);
        }
        _;
    }

    function hasRole(bytes32 role, address account) public view returns (bool) {
        return _roles[role][account];
    }

    function getRoleAdmin(bytes32) external pure returns (bytes32) {
        return DEFAULT_ADMIN_ROLE;
    }

    function defaultAdminCount() external view returns (uint256) {
        return _defaultAdminCount;
    }

    /// @notice Grant any role. Caller must hold DEFAULT_ADMIN_ROLE.
    function grantRole(bytes32 role, address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (account == address(0)) revert ZeroAddress();
        _grantRole(role, account);
    }

    /// @notice Standard admin revocation helper used by the factory cleanup.
    function revokeRole(bytes32 role, address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (role == DEFAULT_ADMIN_ROLE && _roles[role][account] && _defaultAdminCount == 1) {
            revert LastAdminMustUseRenounceLastAdmin();
        }
        _revokeRole(role, account);
    }

    /// @notice OZ-style self-renunciation: account must equal msg.sender.
    /// The final admin must use renounceLastAdmin() instead.
    function renounceRole(bytes32 role, address account) external {
        if (account != msg.sender) revert AccessControlBadConfirmation();
        if (role == DEFAULT_ADMIN_ROLE && _roles[role][account] && _defaultAdminCount == 1) {
            revert LastAdminMustUseRenounceLastAdmin();
        }
        _revokeRole(role, account);
    }

    /// @notice Remove the sole remaining DEFAULT_ADMIN_ROLE holder.
    function renounceLastAdmin() external {
        if (!_roles[DEFAULT_ADMIN_ROLE][msg.sender]) {
            revert AccessControlUnauthorizedAccount(msg.sender, DEFAULT_ADMIN_ROLE);
        }
        if (_defaultAdminCount != 1) revert NotFinalAdmin();
        _revokeRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _transfer(address from, address to, uint256 amount) internal {
        if (from == address(0) || to == address(0)) revert ZeroAddress();

        uint256 balance = _balances[from];
        if (balance < amount) {
            revert ERC20InsufficientBalance(from, balance, amount);
        }

        unchecked {
            _balances[from] = balance - amount;
        }
        _balances[to] += amount;

        emit Transfer(from, to, amount);
    }

    function _grantRole(bytes32 role, address account) internal {
        if (_roles[role][account]) return;

        _roles[role][account] = true;
        if (role == DEFAULT_ADMIN_ROLE) {
            unchecked {
                ++_defaultAdminCount;
            }
        }

        emit RoleGranted(role, account, msg.sender);
    }

    function _revokeRole(bytes32 role, address account) internal {
        if (!_roles[role][account]) return;

        _roles[role][account] = false;
        if (role == DEFAULT_ADMIN_ROLE) {
            unchecked {
                --_defaultAdminCount;
            }
        }

        emit RoleRevoked(role, account, msg.sender);
    }
}

/// @title AuronhoodFactoryV20
/// @notice Deterministic CREATE2 token factory using a Uniswap-V3-style
/// parameters callback so token constructor arguments do not affect the address.
contract AuronhoodFactoryV20 is IAuronhoodParametersV20 {
    // ---------------------------------------------------------------------
    // Exact event
    // ---------------------------------------------------------------------

    event AuronhoodCreated(
        address indexed token,
        uint8 indexed variant,
        string name,
        string symbol,
        uint8 decimals,
        bytes eventParams
    );

    // ---------------------------------------------------------------------
    // Exact params struct
    // ---------------------------------------------------------------------

    struct AssetParamsV1 {
        uint8 version;
        string name;
        string symbol;
        address initialAdmin;
        uint8 decimals;
    }

    struct PendingAuronhoodParameters {
        uint8 version;
        string name;
        string symbol;
        address initialAdmin;
        uint8 decimals;
    }

    // ---------------------------------------------------------------------
    // Constants/selectors
    // ---------------------------------------------------------------------

    uint8 public constant VARIANT_ASSET = 0;

    bytes32 private constant DEFAULT_ADMIN_ROLE = bytes32(0);
    bytes32 private constant MINT_ROLE = keccak256("MINT_ROLE");
    bytes32 private constant BURN_ROLE = keccak256("BURN_ROLE");
    bytes32 private constant METADATA_ROLE = keccak256("METADATA_ROLE");

    bytes4 private constant UPDATE_CONTRACT_URI_SELECTOR = bytes4(keccak256("updateContractURI(string)"));
    bytes4 private constant UPDATE_EXTRA_METADATA_SELECTOR = bytes4(keccak256("updateExtraMetadata(string,string)"));
    bytes4 private constant UPDATE_SUPPLY_CAP_SELECTOR = bytes4(keccak256("updateSupplyCap(uint256)"));
    bytes4 private constant GRANT_ROLE_SELECTOR = bytes4(keccak256("grantRole(bytes32,address)"));

    // NOTE: type(C).creationCode is NOT a compile-time constant, so this must be
    // `immutable` (set in the constructor), not `constant`. The hash value is
    // identical and the token's CREATE2 init code is unaffected, so determinism holds.
    bytes32 public immutable TOKEN_CREATION_CODE_HASH;

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error UnsupportedVariant(uint8 variant);
    error FactoryBusy();
    error InvalidAssetVersion(uint8 version);
    error InvalidNameLength(uint256 length);
    error InvalidSymbolLength(uint256 length);
    error InvalidDecimals(uint8 decimals);
    error InitialAdminMustBeCaller(address expected, address actual);
    error TokenAlreadyDeployed(address token);
    error ParametersUnavailable();
    error UnauthorizedParametersReader(address caller, address expectedToken);
    error EmptyInitCall(uint256 index);
    error UnsupportedInitCall(uint256 index, bytes4 selector);
    error DefaultAdminGrantForbidden(uint256 index);
    error UnsupportedRoleGrant(uint256 index, bytes32 role);
    error InitCallFailed(uint256 index, bytes revertData);
    error FactoryCleanupFailed();
    error IncorrectCreate2Address(address expected, address actual);

    // ---------------------------------------------------------------------
    // Pending deployment state
    // ---------------------------------------------------------------------

    PendingAuronhoodParameters private _pending;
    bool private _creating;
    address private _expectedToken;

    /// @notice Constructor signature: constructor() — no arguments.
    constructor() {
        TOKEN_CREATION_CODE_HASH = keccak256(type(AuronhoodTokenV20).creationCode);
    }

    // ---------------------------------------------------------------------
    // Parameters callback used only by the token under construction
    // ---------------------------------------------------------------------

    function auronhoodParameters()
        external
        view
        returns (
            uint8 version,
            string memory name_,
            string memory symbol_,
            address initialAdmin,
            uint8 decimals_
        )
    {
        if (!_creating) revert ParametersUnavailable();
        if (msg.sender != _expectedToken) {
            revert UnauthorizedParametersReader(msg.sender, _expectedToken);
        }

        PendingAuronhoodParameters storage p = _pending;
        return (p.version, p.name, p.symbol, p.initialAdmin, p.decimals);
    }

    // ---------------------------------------------------------------------
    // Exact external factory interface
    // ---------------------------------------------------------------------

    function createAuronhood(
        uint8 variant,
        bytes32 salt,
        bytes calldata params,
        bytes[] calldata initCalls
    ) external payable returns (address token) {
        if (_creating) revert FactoryBusy();
        if (variant != VARIANT_ASSET) revert UnsupportedVariant(variant);

        AssetParamsV1 memory asset = abi.decode(params, (AssetParamsV1));
        _validateAssetParams(asset);

        bytes32 deploymentSalt = _boundSalt(variant, msg.sender, salt);
        address predicted = _computeAddress(deploymentSalt);
        if (predicted.code.length != 0) revert TokenAlreadyDeployed(predicted);

        _creating = true;
        _expectedToken = predicted;
        _pending = PendingAuronhoodParameters({
            version: asset.version,
            name: asset.name,
            symbol: asset.symbol,
            initialAdmin: asset.initialAdmin,
            decimals: asset.decimals
        });

        // Constructor is payable, so all factoryValue/msg.value is forwarded.
        token = address(new AuronhoodTokenV20{salt: deploymentSalt, value: msg.value}());
        if (token != predicted) revert IncorrectCreate2Address(predicted, token);

        // Clear constructor parameters immediately after deployment as required.
        delete _pending;
        _expectedToken = address(0);

        AuronhoodTokenV20 deployed = AuronhoodTokenV20(token);

        // Metadata initCalls are intentionally first in the orchestrator's list.
        // Give the factory a temporary METADATA_ROLE so those calls can succeed.
        deployed.grantRole(METADATA_ROLE, address(this));

        for (uint256 i; i < initCalls.length; ++i) {
            bytes calldata callData = initCalls[i];
            if (callData.length < 4) revert EmptyInitCall(i);

            bytes4 selector;
            assembly ("memory-safe") {
                selector := calldataload(callData.offset)
            }

            _validateInitCall(i, selector, callData);

            (bool success, bytes memory revertData) = token.call(callData);
            if (!success) revert InitCallFailed(i, revertData);
        }

        // Remove every temporary privilege held by the factory.
        deployed.revokeRole(METADATA_ROLE, address(this));
        deployed.revokeRole(DEFAULT_ADMIN_ROLE, address(this));

        // Guarantee the required post-create admin state.
        if (
            !deployed.hasRole(DEFAULT_ADMIN_ROLE, asset.initialAdmin)
                || deployed.hasRole(DEFAULT_ADMIN_ROLE, address(this))
                || deployed.defaultAdminCount() != 1
        ) {
            revert FactoryCleanupFailed();
        }

        _creating = false;

        emit AuronhoodCreated(token, variant, asset.name, asset.symbol, asset.decimals, params);
    }

    function getAuronhoodAddress(uint8 variant, address sender, bytes32 salt)
        external
        view
        returns (address token)
    {
        if (variant != VARIANT_ASSET) revert UnsupportedVariant(variant);
        token = _computeAddress(_boundSalt(variant, sender, salt));
    }

    // ---------------------------------------------------------------------
    // Optional deterministic helpers
    // ---------------------------------------------------------------------

    function boundSalt(uint8 variant, address sender, bytes32 salt) external pure returns (bytes32) {
        return _boundSalt(variant, sender, salt);
    }

    // ---------------------------------------------------------------------
    // Internal validation/address helpers
    // ---------------------------------------------------------------------

    function _validateAssetParams(AssetParamsV1 memory asset) internal view {
        if (asset.version != 1) revert InvalidAssetVersion(asset.version);

        uint256 nameLength = bytes(asset.name).length;
        if (nameLength < 1 || nameLength > 120) revert InvalidNameLength(nameLength);

        uint256 symbolLength = bytes(asset.symbol).length;
        if (symbolLength < 1 || symbolLength > 24) revert InvalidSymbolLength(symbolLength);

        if (asset.decimals < 6 || asset.decimals > 18) revert InvalidDecimals(asset.decimals);
        if (asset.initialAdmin != msg.sender) {
            revert InitialAdminMustBeCaller(msg.sender, asset.initialAdmin);
        }
    }

    function _validateInitCall(uint256 index, bytes4 selector, bytes calldata callData) internal pure {
        if (
            selector == UPDATE_CONTRACT_URI_SELECTOR || selector == UPDATE_EXTRA_METADATA_SELECTOR
                || selector == UPDATE_SUPPLY_CAP_SELECTOR
        ) {
            return;
        }

        if (selector == GRANT_ROLE_SELECTOR) {
            (bytes32 role,) = abi.decode(callData[4:], (bytes32, address));
            if (role == DEFAULT_ADMIN_ROLE) revert DefaultAdminGrantForbidden(index);
            if (role != MINT_ROLE && role != BURN_ROLE && role != METADATA_ROLE) {
                revert UnsupportedRoleGrant(index, role);
            }
            return;
        }

        revert UnsupportedInitCall(index, selector);
    }

    function _boundSalt(uint8 variant, address sender, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(variant, sender, salt));
    }

    function _computeAddress(bytes32 boundSalt_) internal view returns (address token) {
        bytes32 digest = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), boundSalt_, TOKEN_CREATION_CODE_HASH)
        );
        token = address(uint160(uint256(digest)));
    }
}
