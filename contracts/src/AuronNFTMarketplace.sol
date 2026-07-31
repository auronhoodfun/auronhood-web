// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IAuronERC721Lite {
    function ownerOf(uint256 tokenId) external view returns (address);
    function getApproved(uint256 tokenId) external view returns (address);
    function isApprovedForAll(address owner, address operator) external view returns (bool);
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
}

interface IAuronERC1155Lite {
    function balanceOf(address account, uint256 id) external view returns (uint256);
    function isApprovedForAll(address account, address operator) external view returns (bool);
    function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes calldata data) external;
}

interface IAuronRoyaltyLite {
    function royaltyInfo(uint256 tokenId, uint256 salePrice) external view returns (address receiver, uint256 royaltyAmount);
}

/// @notice Minimal on-chain NFT marketplace for Auron ERC721 art and ERC1155 bonding items.
/// @dev Non-custodial listings: the NFT stays in the seller wallet until buy/offer acceptance.
contract AuronNFTMarketplace {
    uint8 public constant TYPE_ERC721 = 1;
    uint8 public constant TYPE_ERC1155 = 2;
    uint96 public constant MAX_PLATFORM_FEE_BPS = 500; // 5% hard cap

    address public owner;
    address public feeReceiver;
    uint96 public platformFeeBps;
    uint256 public nextListingId = 1;
    uint256 public nextOfferId = 1;
    uint256 private _lock = 1;

    struct Listing {
        uint256 id;
        address seller;
        address collection;
        uint256 tokenId;
        uint256 amount;
        uint256 price;
        uint8 tokenType;
        bool active;
        uint64 createdAt;
    }

    struct Offer {
        uint256 id;
        address buyer;
        address collection;
        uint256 tokenId;
        uint256 amount;
        uint256 price;
        uint8 tokenType;
        uint64 expiresAt;
        bool active;
        uint64 createdAt;
    }

    mapping(uint256 => Listing) public listings;
    mapping(bytes32 => uint256) public listingOf;
    mapping(uint256 => Offer) public offers;
    mapping(bytes32 => uint256) public bestOfferOf;
    mapping(bytes32 => bool) public usedLazyOrder;

    event Listed(
        uint256 indexed listingId,
        address indexed seller,
        address indexed collection,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint8 tokenType
    );
    event ListingCancelled(uint256 indexed listingId);
    event Purchased(uint256 indexed listingId, address indexed buyer, address indexed seller, uint256 price);
    event LazyPurchased(bytes32 indexed orderHash, address indexed buyer, address indexed seller, address collection, uint256 tokenId, uint256 price, uint8 tokenType);
    event OfferMade(
        uint256 indexed offerId,
        address indexed buyer,
        address indexed collection,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint8 tokenType,
        uint64 expiresAt
    );
    event OfferCancelled(uint256 indexed offerId);
    event OfferAccepted(uint256 indexed offerId, address indexed seller, address indexed buyer, uint256 price);
    event FeeUpdated(address indexed feeReceiver, uint96 platformFeeBps);

    error Unauthorized();
    error ReentrantCall();
    error InvalidAddress();
    error InvalidAmount();
    error InvalidPrice();
    error NotOwner();
    error NotApproved();
    error AlreadyListed();
    error ListingInactive();
    error OfferInactive();
    error OfferExpired();
    error InsufficientPayment();
    error TransferFailed();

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

    constructor(address feeReceiver_, uint96 platformFeeBps_) {
        if (feeReceiver_ == address(0)) revert InvalidAddress();
        if (platformFeeBps_ > MAX_PLATFORM_FEE_BPS) revert InvalidAmount();
        owner = msg.sender;
        feeReceiver = feeReceiver_;
        platformFeeBps = platformFeeBps_;
        emit FeeUpdated(feeReceiver_, platformFeeBps_);
    }

    receive() external payable {}

    function transferOwnership(address nextOwner) external onlyOwner {
        if (nextOwner == address(0)) revert InvalidAddress();
        owner = nextOwner;
    }

    function setFee(address nextReceiver, uint96 nextFeeBps) external onlyOwner {
        if (nextReceiver == address(0)) revert InvalidAddress();
        if (nextFeeBps > MAX_PLATFORM_FEE_BPS) revert InvalidAmount();
        feeReceiver = nextReceiver;
        platformFeeBps = nextFeeBps;
        emit FeeUpdated(nextReceiver, nextFeeBps);
    }

    function assetKey(address collection, uint256 tokenId) public pure returns (bytes32) {
        return keccak256(abi.encode(collection, tokenId));
    }

    function getListingForAsset(address collection, uint256 tokenId) external view returns (Listing memory listing) {
        uint256 id = listingOf[assetKey(collection, tokenId)];
        if (id != 0) listing = listings[id];
    }

    function getBestOfferForAsset(address collection, uint256 tokenId) external view returns (Offer memory offer) {
        uint256 id = bestOfferOf[assetKey(collection, tokenId)];
        if (id != 0) offer = offers[id];
    }

    function listERC721(address collection, uint256 tokenId, uint256 price) external nonReentrant returns (uint256 id) {
        if (collection == address(0)) revert InvalidAddress();
        if (price == 0) revert InvalidPrice();
        bytes32 key = assetKey(collection, tokenId);
        uint256 activeId = listingOf[key];
        if (activeId != 0 && listings[activeId].active) revert AlreadyListed();

        IAuronERC721Lite nft = IAuronERC721Lite(collection);
        address holder = nft.ownerOf(tokenId);
        if (holder != msg.sender) revert NotOwner();
        if (nft.getApproved(tokenId) != address(this) && !nft.isApprovedForAll(msg.sender, address(this))) revert NotApproved();

        id = nextListingId++;
        listings[id] = Listing(id, msg.sender, collection, tokenId, 1, price, TYPE_ERC721, true, uint64(block.timestamp));
        listingOf[key] = id;
        emit Listed(id, msg.sender, collection, tokenId, 1, price, TYPE_ERC721);
    }

    function listERC1155(address collection, uint256 tokenId, uint256 amount, uint256 price) external nonReentrant returns (uint256 id) {
        if (collection == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (price == 0) revert InvalidPrice();
        bytes32 key = assetKey(collection, tokenId);
        uint256 activeId = listingOf[key];
        if (activeId != 0 && listings[activeId].active) revert AlreadyListed();

        IAuronERC1155Lite nft = IAuronERC1155Lite(collection);
        if (nft.balanceOf(msg.sender, tokenId) < amount) revert NotOwner();
        if (!nft.isApprovedForAll(msg.sender, address(this))) revert NotApproved();

        id = nextListingId++;
        listings[id] = Listing(id, msg.sender, collection, tokenId, amount, price, TYPE_ERC1155, true, uint64(block.timestamp));
        listingOf[key] = id;
        emit Listed(id, msg.sender, collection, tokenId, amount, price, TYPE_ERC1155);
    }

    function cancelListing(uint256 listingId) external nonReentrant {
        Listing storage l = listings[listingId];
        if (!l.active) revert ListingInactive();
        if (l.seller != msg.sender) revert Unauthorized();
        l.active = false;
        bytes32 key = assetKey(l.collection, l.tokenId);
        if (listingOf[key] == listingId) listingOf[key] = 0;
        emit ListingCancelled(listingId);
    }

    function buy(uint256 listingId) external payable nonReentrant {
        Listing storage l = listings[listingId];
        if (!l.active) revert ListingInactive();
        if (msg.value < l.price) revert InsufficientPayment();

        l.active = false;
        bytes32 key = assetKey(l.collection, l.tokenId);
        if (listingOf[key] == listingId) listingOf[key] = 0;

        if (l.tokenType == TYPE_ERC721) {
            IAuronERC721Lite(l.collection).safeTransferFrom(l.seller, msg.sender, l.tokenId);
        } else {
            IAuronERC1155Lite(l.collection).safeTransferFrom(l.seller, msg.sender, l.tokenId, l.amount, "");
        }

        _payout(l.collection, l.tokenId, l.seller, l.price);
        _refund(msg.value - l.price);
        emit Purchased(listingId, msg.sender, l.seller, l.price);
    }

    function makeOfferERC721(address collection, uint256 tokenId, uint64 expiresAt) external payable nonReentrant returns (uint256 id) {
        id = _makeOffer(collection, tokenId, 1, TYPE_ERC721, expiresAt);
    }

    function makeOfferERC1155(address collection, uint256 tokenId, uint256 amount, uint64 expiresAt) external payable nonReentrant returns (uint256 id) {
        if (amount == 0) revert InvalidAmount();
        id = _makeOffer(collection, tokenId, amount, TYPE_ERC1155, expiresAt);
    }

    function cancelOffer(uint256 offerId) external nonReentrant {
        Offer storage ofr = offers[offerId];
        if (!ofr.active) revert OfferInactive();
        if (ofr.buyer != msg.sender) revert Unauthorized();
        ofr.active = false;
        _refund(ofr.price);
        emit OfferCancelled(offerId);
    }

    function acceptOffer(uint256 offerId) external nonReentrant {
        Offer storage ofr = offers[offerId];
        if (!ofr.active) revert OfferInactive();
        if (ofr.expiresAt != 0 && ofr.expiresAt < block.timestamp) revert OfferExpired();
        ofr.active = false;

        if (ofr.tokenType == TYPE_ERC721) {
            IAuronERC721Lite nft = IAuronERC721Lite(ofr.collection);
            if (nft.ownerOf(ofr.tokenId) != msg.sender) revert NotOwner();
            if (nft.getApproved(ofr.tokenId) != address(this) && !nft.isApprovedForAll(msg.sender, address(this))) revert NotApproved();
            nft.safeTransferFrom(msg.sender, ofr.buyer, ofr.tokenId);
        } else {
            IAuronERC1155Lite nft = IAuronERC1155Lite(ofr.collection);
            if (nft.balanceOf(msg.sender, ofr.tokenId) < ofr.amount) revert NotOwner();
            if (!nft.isApprovedForAll(msg.sender, address(this))) revert NotApproved();
            nft.safeTransferFrom(msg.sender, ofr.buyer, ofr.tokenId, ofr.amount, "");
        }

        _payout(ofr.collection, ofr.tokenId, msg.sender, ofr.price);
        bytes32 key = assetKey(ofr.collection, ofr.tokenId);
        if (bestOfferOf[key] == offerId) bestOfferOf[key] = 0;
        emit OfferAccepted(offerId, msg.sender, ofr.buyer, ofr.price);
    }


    function lazyOrderHash(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint8 tokenType,
        uint256 nonce,
        uint64 deadline
    ) public view returns (bytes32) {
        return keccak256(abi.encodePacked(
            "AURON_LAZY_LISTING_V1",
            block.chainid,
            address(this),
            seller,
            collection,
            tokenId,
            amount,
            price,
            tokenType,
            nonce,
            deadline
        ));
    }

    function collectionLazyOrderHash(
        address seller,
        address collection,
        uint256 price,
        uint8 tokenType,
        uint256 nonce,
        uint64 deadline
    ) public view returns (bytes32) {
        return keccak256(abi.encodePacked(
            "AURON_COLLECTION_LAZY_LISTING_V1",
            block.chainid,
            address(this),
            seller,
            collection,
            price,
            tokenType,
            nonce,
            deadline
        ));
    }

    function buySignedERC721(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 price,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature
    ) external payable nonReentrant {
        _buySigned(seller, collection, tokenId, 1, price, TYPE_ERC721, nonce, deadline, signature, false);
    }

    function buySignedERC1155(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature
    ) external payable nonReentrant {
        _buySigned(seller, collection, tokenId, amount, price, TYPE_ERC1155, nonce, deadline, signature, false);
    }

    function buySignedCollectionERC721(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 price,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature
    ) external payable nonReentrant {
        _buySigned(seller, collection, tokenId, 1, price, TYPE_ERC721, nonce, deadline, signature, true);
    }

    function buySignedCollectionERC1155(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 price,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature
    ) external payable nonReentrant {
        _buySigned(seller, collection, tokenId, 1, price, TYPE_ERC1155, nonce, deadline, signature, true);
    }

    function _buySigned(
        address seller,
        address collection,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint8 tokenType,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature,
        bool collectionWide
    ) private {
        if (seller == address(0) || collection == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (price == 0) revert InvalidPrice();
        if (deadline != 0 && deadline < block.timestamp) revert OfferExpired();
        if (msg.value < price) revert InsufficientPayment();

        bytes32 h = collectionWide
            ? collectionLazyOrderHash(seller, collection, price, tokenType, nonce, deadline)
            : lazyOrderHash(seller, collection, tokenId, amount, price, tokenType, nonce, deadline);
        if (usedLazyOrder[h]) revert ListingInactive();
        if (_recoverEthSigned(h, signature) != seller) revert Unauthorized();
        usedLazyOrder[h] = true;

        if (tokenType == TYPE_ERC721) {
            IAuronERC721Lite nft = IAuronERC721Lite(collection);
            if (nft.ownerOf(tokenId) != seller) revert NotOwner();
            if (nft.getApproved(tokenId) != address(this) && !nft.isApprovedForAll(seller, address(this))) revert NotApproved();
            nft.safeTransferFrom(seller, msg.sender, tokenId);
        } else {
            IAuronERC1155Lite nft = IAuronERC1155Lite(collection);
            if (nft.balanceOf(seller, tokenId) < amount) revert NotOwner();
            if (!nft.isApprovedForAll(seller, address(this))) revert NotApproved();
            nft.safeTransferFrom(seller, msg.sender, tokenId, amount, "");
        }
        _payout(collection, tokenId, seller, price);
        _refund(msg.value - price);
        emit LazyPurchased(h, msg.sender, seller, collection, tokenId, price, tokenType);
    }

    function _recoverEthSigned(bytes32 h, bytes calldata sig) private pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        bytes32 prefixed = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", h));
        return ecrecover(prefixed, v, r, s);
    }

    function _makeOffer(address collection, uint256 tokenId, uint256 amount, uint8 tokenType, uint64 expiresAt) private returns (uint256 id) {
        if (collection == address(0)) revert InvalidAddress();
        if (msg.value == 0) revert InvalidPrice();
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert OfferExpired();
        id = nextOfferId++;
        offers[id] = Offer(id, msg.sender, collection, tokenId, amount, msg.value, tokenType, expiresAt, true, uint64(block.timestamp));
        bytes32 key = assetKey(collection, tokenId);
        uint256 bestId = bestOfferOf[key];
        if (bestId == 0 || !offers[bestId].active || msg.value > offers[bestId].price) bestOfferOf[key] = id;
        emit OfferMade(id, msg.sender, collection, tokenId, amount, msg.value, tokenType, expiresAt);
    }

    function _payout(address collection, uint256 tokenId, address seller, uint256 gross) private {
        uint256 platform = gross * platformFeeBps / 10_000;
        uint256 royalty;
        address royaltyReceiver;
        try IAuronRoyaltyLite(collection).royaltyInfo(tokenId, gross) returns (address receiver, uint256 amount) {
            if (receiver != address(0) && amount < gross - platform) {
                royaltyReceiver = receiver;
                royalty = amount;
            }
        } catch {}
        if (platform != 0) _send(payable(feeReceiver), platform);
        if (royalty != 0) _send(payable(royaltyReceiver), royalty);
        _send(payable(seller), gross - platform - royalty);
    }

    function _refund(uint256 amount) private {
        if (amount != 0) _send(payable(msg.sender), amount);
    }

    function _send(address payable to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
