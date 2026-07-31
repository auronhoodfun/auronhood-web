// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IERC721Receiver {
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data)
        external returns (bytes4);
}

interface IERC1155Receiver {
    function onERC1155Received(address operator, address from, uint256 id, uint256 value, bytes calldata data)
        external returns (bytes4);
    function onERC1155BatchReceived(
        address operator, address from, uint256[] calldata ids, uint256[] calldata values, bytes calldata data
    ) external returns (bytes4);
}

abstract contract AuronOwned {
    address public owner;
    uint256 private _lock = 1;

    error Unauthorized();
    error ReentrantCall();
    error TransferFailed();

    constructor(address owner_) {
        owner = owner_;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert ReentrantCall();
        _lock = 2;
        _;
        _lock = 1;
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        require(nextOwner != address(0), "ZERO_OWNER");
        owner = nextOwner;
    }

    function withdraw(address payable recipient) external onlyOwner nonReentrant {
        require(recipient != address(0), "ZERO_RECIPIENT");
        (bool ok,) = recipient.call{value: address(this).balance}("");
        if (!ok) revert TransferFailed();
    }
}

library AuronStrings {
    function toString(uint256 value) internal pure returns (string memory) {
        if (value == 0) return "0";
        uint256 n = value;
        uint256 digits;
        while (n != 0) {
            digits++;
            n /= 10;
        }
        bytes memory out = new bytes(digits);
        while (value != 0) {
            digits--;
            out[digits] = bytes1(uint8(48 + value % 10));
            value /= 10;
        }
        return string(out);
    }
}

contract AuronArtCollection is AuronOwned {
    using AuronStrings for uint256;

    string public name;
    string public symbol;
    string public baseURI;
    string public contractURI;
    uint256 public immutable maxSupply;
    uint256 public mintPrice;
    uint96 public royaltyBps;
    uint256 public totalSupply;

    mapping(uint256 => address) private _ownerOf;
    mapping(address => uint256) private _balanceOf;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);
    event Minted(address indexed minter, uint256 indexed tokenId, uint256 paid);

    constructor(
        address creator,
        string memory name_,
        string memory symbol_,
        uint256 maxSupply_,
        uint256 mintPrice_,
        uint96 royaltyBps_,
        string memory baseURI_
    ) AuronOwned(creator) {
        require(maxSupply_ > 0, "ZERO_SUPPLY");
        require(royaltyBps_ <= 1_000, "ROYALTY_TOO_HIGH");
        name = name_;
        symbol = symbol_;
        maxSupply = maxSupply_;
        mintPrice = mintPrice_;
        royaltyBps = royaltyBps_;
        baseURI = baseURI_;
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0x80ac58cd || id == 0x5b5e139f || id == 0x2a55205a;
    }

    function balanceOf(address account) external view returns (uint256) {
        require(account != address(0), "ZERO_ACCOUNT");
        return _balanceOf[account];
    }

    function ownerOf(uint256 tokenId) public view returns (address) {
        address holder = _ownerOf[tokenId];
        require(holder != address(0), "NOT_MINTED");
        return holder;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        ownerOf(tokenId);
        return string.concat(baseURI, tokenId.toString());
    }

    function royaltyInfo(uint256, uint256 salePrice) external view returns (address, uint256) {
        return (owner, salePrice * royaltyBps / 10_000);
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function approve(address approved, uint256 tokenId) external {
        address holder = ownerOf(tokenId);
        require(msg.sender == holder || isApprovedForAll[holder][msg.sender], "NOT_AUTHORIZED");
        getApproved[tokenId] = approved;
        emit Approval(holder, approved, tokenId);
    }

    function mint(uint256 quantity) external payable nonReentrant {
        require(quantity > 0 && quantity <= 20, "INVALID_QUANTITY");
        require(totalSupply + quantity <= maxSupply, "SOLD_OUT");
        uint256 cost = mintPrice * quantity;
        require(msg.value >= cost, "INSUFFICIENT_PAYMENT");

        _mintTo(msg.sender, quantity, mintPrice);
        _refund(msg.value - cost);
    }

    function ownerMint(address recipient, uint256 quantity) external onlyOwner {
        require(recipient != address(0), "ZERO_RECIPIENT");
        require(quantity > 0 && quantity <= 20, "INVALID_QUANTITY");
        require(totalSupply + quantity <= maxSupply, "SOLD_OUT");
        _mintTo(recipient, quantity, 0);
    }

    function _mintTo(address recipient, uint256 quantity, uint256 unitPrice) internal {
        for (uint256 i; i < quantity; i++) {
            uint256 tokenId = ++totalSupply;
            _ownerOf[tokenId] = recipient;
            _balanceOf[recipient]++;
            emit Transfer(address(0), recipient, tokenId);
            emit Minted(recipient, tokenId, unitPrice);
        }
    }

    function transferFrom(address from, address to, uint256 tokenId) public {
        require(to != address(0), "ZERO_RECIPIENT");
        address holder = ownerOf(tokenId);
        require(holder == from, "WRONG_FROM");
        require(
            msg.sender == holder || msg.sender == getApproved[tokenId] || isApprovedForAll[holder][msg.sender],
            "NOT_AUTHORIZED"
        );
        delete getApproved[tokenId];
        _balanceOf[from]--;
        _balanceOf[to]++;
        _ownerOf[tokenId] = to;
        emit Transfer(from, to, tokenId);
    }

    function safeTransferFrom(address from, address to, uint256 tokenId) external {
        safeTransferFrom(from, to, tokenId, "");
    }

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes memory data) public {
        transferFrom(from, to, tokenId);
        if (to.code.length != 0) {
            require(
                IERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data)
                    == IERC721Receiver.onERC721Received.selector,
                "UNSAFE_RECIPIENT"
            );
        }
    }

    function setBaseURI(string calldata nextURI) external onlyOwner {
        baseURI = nextURI;
    }

    function setContractURI(string calldata nextURI) external onlyOwner {
        contractURI = nextURI;
    }

    function setCollectionURIs(string calldata baseURI_, string calldata contractURI_) external onlyOwner {
        baseURI = baseURI_;
        contractURI = contractURI_;
    }

    function setMintPrice(uint256 nextPrice) external onlyOwner {
        mintPrice = nextPrice;
    }

    function _refund(uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}

contract AuronBondingCollection is AuronOwned {
    string public constant VERSION = "AURON_NFT_BONDING_V20";
    uint256 public constant LEGACY_TOKEN_ID = 1;

    string public name;
    string public symbol;
    string private _uri;
    string private _tokenBase;
    uint256 public immutable maxSupply;
    uint256 public immutable startPrice;
    uint256 public immutable priceStep;
    uint256 public immutable maxPerWallet;
    uint64 public immutable mintEndsAt;
    uint96 public royaltyBps;
    uint256 public totalSupply;
    address payable public immutable liquidityFundingReceiver;
    address payable public immutable treasury;
    bool private _graduationReady;
    bool public graduated;
    address public graduatedToken;
    address public tokenVault;
    address public tokenVesting;
    address public tokenAirdrop;
    address public tokenGovernanceBurn;
    address public immutable graduationOperator;

    mapping(address => mapping(uint256 => uint256)) private _balance;
    mapping(address => uint256) public mintedBy;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value);
    event TransferBatch(
        address indexed operator, address indexed from, address indexed to, uint256[] ids, uint256[] values
    );
    event ApprovalForAll(address indexed account, address indexed operator, bool approved);
    event URI(string value, uint256 indexed id);
    event Minted(address indexed minter, uint256 quantity, uint256 paid, uint256 newSupply);
    event MintProceedsSplit(uint256 creatorAmount, uint256 liquidityAmount, uint256 treasuryAmount);
    event GraduationReached(uint256 finalSupply, uint256 timestamp);
    event TokenGraduated(
        address indexed token,
        address vault,
        address vesting,
        address airdrop,
        address governanceBurn
    );
    event GraduationOperatorUpdated(address indexed operator);

    constructor(
        address creator,
        string memory name_,
        string memory symbol_,
        uint256 maxSupply_,
        uint256 startPrice_,
        uint256 priceStep_,
        uint256 maxPerWallet_,
        uint64 mintEndsAt_,
        uint96 royaltyBps_,
        string memory uri_,
        address graduationOperator_,
        address payable liquidityFundingReceiver_,
        address payable treasury_
    ) AuronOwned(creator) {
        require(maxSupply_ > 0, "ZERO_SUPPLY");
        require(royaltyBps_ <= 1_000, "ROYALTY_TOO_HIGH");
        name = name_;
        symbol = symbol_;
        maxSupply = maxSupply_;
        startPrice = startPrice_;
        priceStep = priceStep_;
        require(maxPerWallet_ == 0 || maxPerWallet_ <= maxSupply_, "BAD_WALLET_LIMIT");
        require(mintEndsAt_ == 0 || mintEndsAt_ > block.timestamp, "BAD_MINT_END");
        maxPerWallet = maxPerWallet_;
        mintEndsAt = mintEndsAt_;
        royaltyBps = royaltyBps_;
        _uri = uri_;
        require(graduationOperator_ != address(0), "ZERO_GRADUATION_OPERATOR");
        require(liquidityFundingReceiver_ != address(0), "ZERO_LIQUIDITY_RECEIVER");
        require(treasury_ != address(0), "ZERO_TREASURY");
        graduationOperator = graduationOperator_;
        liquidityFundingReceiver = liquidityFundingReceiver_;
        treasury = treasury_;
        emit GraduationOperatorUpdated(graduationOperator_);
        emit URI(uri_, 0);
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0xd9b67a26 || id == 0x0e89341c || id == 0x2a55205a;
    }

    function uri(uint256 id) external view returns (string memory) {
        require(id > 0 && id <= maxSupply, "INVALID_ID");
        if (bytes(_tokenBase).length != 0) return string.concat(_tokenBase, AuronStrings.toString(id));
        return _uri;
    }

    function contractURI() external view returns (string memory) {
        return _uri;
    }

    function balanceOf(address account, uint256 id) public view returns (uint256) {
        require(account != address(0), "ZERO_ACCOUNT");
        if (id == 0 || id > maxSupply) return 0;
        return _balance[account][id];
    }

    function balanceOfBatch(address[] calldata accounts, uint256[] calldata ids)
        external view returns (uint256[] memory values)
    {
        require(accounts.length == ids.length, "LENGTH_MISMATCH");
        values = new uint256[](accounts.length);
        for (uint256 i; i < accounts.length; i++) values[i] = balanceOf(accounts[i], ids[i]);
    }

    function royaltyInfo(uint256, uint256 salePrice) external view returns (address, uint256) {
        return (owner, salePrice * royaltyBps / 10_000);
    }

    function currentPrice() public view returns (uint256) {
        return startPrice + priceStep * totalSupply;
    }

    function graduationReady() public view returns (bool) {
        return _graduationReady || totalSupply == maxSupply
            || (totalSupply > 0 && mintEndsAt != 0 && block.timestamp >= mintEndsAt);
    }

    function quoteMint(uint256 quantity) public view returns (uint256) {
        require(quantity > 0, "ZERO_QUANTITY");
        return quantity * startPrice + priceStep * (quantity * totalSupply + quantity * (quantity - 1) / 2);
    }

    function mint(uint256 quantity) external payable nonReentrant {
        require(quantity > 0 && quantity <= 50, "INVALID_QUANTITY");
        require(mintEndsAt == 0 || block.timestamp < mintEndsAt, "MINT_ENDED");
        require(totalSupply + quantity <= maxSupply, "SOLD_OUT");
        require(maxPerWallet == 0 || mintedBy[msg.sender] + quantity <= maxPerWallet, "WALLET_LIMIT");
        uint256 cost = quoteMint(quantity);
        require(msg.value >= cost, "INSUFFICIENT_PAYMENT");

        uint256 startId = totalSupply + 1;
        for (uint256 i; i < quantity; i++) {
            uint256 tokenId = startId + i;
            _balance[msg.sender][tokenId] = 1;
            emit TransferSingle(msg.sender, address(0), msg.sender, tokenId, 1);
        }
        totalSupply += quantity;
        mintedBy[msg.sender] += quantity;
        emit Minted(msg.sender, quantity, cost, totalSupply);

        if (totalSupply == maxSupply && !_graduationReady) {
            _graduationReady = true;
            emit GraduationReached(totalSupply, block.timestamp);
        }
        _splitProceeds(cost);
        _refund(msg.value - cost);
    }

    function _splitProceeds(uint256 amount) private {
        if (amount == 0) return;
        uint256 creatorAmount = amount * 8_000 / 10_000;
        uint256 liquidityAmount = amount * 1_000 / 10_000;
        uint256 treasuryAmount = amount - creatorAmount - liquidityAmount;
        _send(payable(owner), creatorAmount);
        _send(liquidityFundingReceiver, liquidityAmount);
        _send(treasury, treasuryAmount);
        emit MintProceedsSplit(creatorAmount, liquidityAmount, treasuryAmount);
    }

    function _send(address payable recipient, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = recipient.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes calldata data) external {
        require(id > 0 && id <= maxSupply, "INVALID_ID");
        require(value == 1, "INVALID_AMOUNT");
        require(to != address(0), "ZERO_RECIPIENT");
        require(msg.sender == from || isApprovedForAll[from][msg.sender], "NOT_AUTHORIZED");
        require(_balance[from][id] >= value, "INSUFFICIENT_BALANCE");
        _balance[from][id] -= value;
        _balance[to][id] += value;
        emit TransferSingle(msg.sender, from, to, id, value);
        if (to.code.length != 0) {
            require(
                IERC1155Receiver(to).onERC1155Received(msg.sender, from, id, value, data)
                    == IERC1155Receiver.onERC1155Received.selector,
                "UNSAFE_RECIPIENT"
            );
        }
    }

    function safeBatchTransferFrom(
        address from, address to, uint256[] calldata ids, uint256[] calldata values, bytes calldata data
    ) external {
        require(ids.length == values.length, "LENGTH_MISMATCH");
        require(to != address(0), "ZERO_RECIPIENT");
        require(msg.sender == from || isApprovedForAll[from][msg.sender], "NOT_AUTHORIZED");
        for (uint256 i; i < ids.length; i++) {
            require(ids[i] > 0 && ids[i] <= maxSupply, "INVALID_ID");
            require(values[i] == 1, "INVALID_AMOUNT");
            require(_balance[from][ids[i]] >= values[i], "INSUFFICIENT_BALANCE");
            _balance[from][ids[i]] -= values[i];
            _balance[to][ids[i]] += values[i];
        }
        emit TransferBatch(msg.sender, from, to, ids, values);
        if (to.code.length != 0) {
            require(
                IERC1155Receiver(to).onERC1155BatchReceived(msg.sender, from, ids, values, data)
                    == IERC1155Receiver.onERC1155BatchReceived.selector,
                "UNSAFE_RECIPIENT"
            );
        }
    }

    modifier onlyGraduationOperator() {
        if (msg.sender != graduationOperator) revert Unauthorized();
        _;
    }

    function setURI(string calldata nextURI) external onlyOwner {
        _uri = nextURI;
        emit URI(nextURI, 0);
    }

    function setTokenBaseURI(string calldata nextBase) external onlyOwner {
        _tokenBase = nextBase;
        emit URI(nextBase, 0);
    }

    /// @notice Auronhood-native graduation path. Auronhood tokens are created by the Base Auronhood
    /// factory/precompile and are not registered in the legacy public launcher.
    /// The collection owner links the created Auronhood token and the 4 Auron vaults here.
    /// tokenVault stores the Liquidity Vault; tokenGovernanceBurn stores the Burn Vault
    /// for backwards-compatible reads by the current UI.
    function recordAuronhoodGraduation(
        address token,
        address liquidityVault,
        address vestingVault,
        address airdropVault,
        address burnVault
    ) external onlyGraduationOperator {
        require(graduationReady(), "NOT_READY");
        require(!graduated, "ALREADY_GRADUATED");
        require(token != address(0), "ZERO_TOKEN");
        _recordGraduation(token, liquidityVault, vestingVault, airdropVault, burnVault);
    }

    function _recordGraduation(address token, address vault, address vesting, address airdrop, address governanceBurn) private {
        graduated = true;
        graduatedToken = token;
        tokenVault = vault;
        tokenVesting = vesting;
        tokenAirdrop = airdrop;
        tokenGovernanceBurn = governanceBurn;
        emit TokenGraduated(token, vault, vesting, airdrop, governanceBurn);
    }

    function _refund(uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}

contract AuronNFTFactory {
    string public constant VERSION = "AURON_NFT_FACTORY_V20";
    address public immutable graduationOperator;
    address payable public immutable liquidityFundingReceiver;
    address payable public immutable treasury;
    address[] public collections;
    mapping(address => address[]) private _byCreator;
    mapping(address => bool) public isAuronCollection;

    event CollectionCreated(
        address indexed collection, address indexed creator, uint8 indexed collectionType, string name, string symbol
    );
    event ArtCollectionMinted(address indexed collection, address indexed creator, uint256 quantity);

    constructor(
        address graduationOperator_,
        address payable liquidityFundingReceiver_,
        address payable treasury_
    ) {
        require(graduationOperator_ != address(0), "ZERO_GRADUATION_OPERATOR");
        require(liquidityFundingReceiver_ != address(0), "ZERO_LIQUIDITY_RECEIVER");
        require(treasury_ != address(0), "ZERO_TREASURY");
        graduationOperator = graduationOperator_;
        liquidityFundingReceiver = liquidityFundingReceiver_;
        treasury = treasury_;
    }

    function createArtCollection(
        string calldata name,
        string calldata symbol,
        uint256 maxSupply,
        uint256 mintPrice,
        uint96 royaltyBps,
        string calldata baseURI
    ) external returns (address collection) {
        collection = address(new AuronArtCollection(
            msg.sender, name, symbol, maxSupply, mintPrice, royaltyBps, baseURI
        ));
        _record(collection, msg.sender);
        emit CollectionCreated(collection, msg.sender, 1, name, symbol);
    }

    function createArtCollectionAndMint(
        string calldata name,
        string calldata symbol,
        uint256 maxSupply,
        uint256 mintPrice,
        uint96 royaltyBps,
        string calldata baseURI,
        uint256 quantity
    ) external returns (address collection) {
        require(quantity > 0 && quantity <= 20, "INVALID_QUANTITY");
        collection = address(new AuronArtCollection(
            address(this), name, symbol, maxSupply, mintPrice, royaltyBps, baseURI
        ));
        AuronArtCollection(collection).ownerMint(msg.sender, quantity);
        AuronArtCollection(collection).transferOwnership(msg.sender);
        _record(collection, msg.sender);
        emit CollectionCreated(collection, msg.sender, 1, name, symbol);
        emit ArtCollectionMinted(collection, msg.sender, quantity);
    }

    function createBondingCollection(
        string calldata name,
        string calldata symbol,
        uint256 maxSupply,
        uint256 startPrice,
        uint256 priceStep,
        uint256 maxPerWallet,
        uint64 mintEndsAt,
        uint96 royaltyBps,
        string calldata uri
    ) external returns (address collection) {
        collection = address(new AuronBondingCollection(
            msg.sender, name, symbol, maxSupply, startPrice, priceStep, maxPerWallet, mintEndsAt, royaltyBps, uri,
            graduationOperator, liquidityFundingReceiver, treasury
        ));
        _record(collection, msg.sender);
        emit CollectionCreated(collection, msg.sender, 2, name, symbol);
    }

    function collectionCount() external view returns (uint256) {
        return collections.length;
    }

    function collectionsByCreator(address creator) external view returns (address[] memory) {
        return _byCreator[creator];
    }

    function _record(address collection, address creator) private {
        collections.push(collection);
        _byCreator[creator].push(collection);
        isAuronCollection[collection] = true;
    }
}
